import { existsSync } from "node:fs";

import { convertToOpenAPISchema } from "@standard-community/standard-openapi/convert";
import type { OpenAPIV3_1 } from "openapi-types";
import { dirname, resolve } from "pathe";
import { createGenerator, type Config as TsjConfig } from "ts-json-schema-generator";
import ts from "typescript";

export interface UnwrappedTypedResponse {
  readonly status: string;
  readonly format: string;
  readonly payloadType?: ts.Type | undefined;
}

export interface TsAnalyzerContext {
  readonly program: ts.Program;
  readonly checker: ts.TypeChecker;
  readonly routesType?: ts.Type | undefined;
  readonly layoutsType?: ts.Type | undefined;
  readonly convertType: (
    type: ts.Type,
    components: OpenAPIV3_1.ComponentsObject,
    routeLabel?: string,
  ) => OpenAPIV3_1.SchemaObject | undefined;
}

const EMPTY_TYPE_FLAGS =
  ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Never | ts.TypeFlags.Null;

/** Expands finite literal status unions (e.g. `200 | 201`), falling back to `"default"`. */
function getStatusStrings(type: ts.Type): string[] {
  if (type.isNumberLiteral()) return [String(type.value)];
  if (type.isStringLiteral()) return [type.value];

  if (type.isUnion()) {
    const literals = type.types.flatMap((member) =>
      member.isNumberLiteral() || member.isStringLiteral() ? getStatusStrings(member) : [],
    );
    if (literals.length === type.types.length) return [...new Set(literals)];
  }

  return ["default"];
}

function walkTypePath(
  checker: ts.TypeChecker,
  root: ts.Type,
  segments: readonly string[],
): ts.Type | undefined {
  let current: ts.Type = root;
  for (const segment of segments) {
    const prop = current.getProperty(segment);
    if (!prop) return undefined;
    current = checker.getNonNullableType(checker.getTypeOfSymbol(prop));
  }
  return current;
}

/** Unwraps `Promise<TypedResponse<T, TStatus, TFormat> | ...>` into status/format/payload tuples. */
export function unwrapTypedResponseMembers(
  type: ts.Type,
  checker: ts.TypeChecker,
  options?: { readonly includeUntypedFallback?: boolean | undefined },
): UnwrappedTypedResponse[] {
  const includeUntypedFallback = options?.includeUntypedFallback ?? true;
  const awaited = checker.getAwaitedType(type) ?? type;
  const members = awaited.isUnion() ? awaited.types : [awaited];
  const results: UnwrappedTypedResponse[] = [];

  for (const member of members) {
    if (member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Never | ts.TypeFlags.Void)) {
      continue;
    }

    const statusProp = member.getProperty("_status");
    const formatProp = member.getProperty("_format");
    const dataProp = member.getProperty("_data");

    if (statusProp && formatProp) {
      const statusType = checker.getNonNullableType(checker.getTypeOfSymbol(statusProp));
      const formatType = checker.getNonNullableType(checker.getTypeOfSymbol(formatProp));
      const rawDataType = dataProp ? checker.getTypeOfSymbol(dataProp) : undefined;
      const dataType =
        rawDataType && !(rawDataType.flags & ts.TypeFlags.Unknown)
          ? checker.getNonNullableType(rawDataType)
          : undefined;

      const status = getStatusStrings(statusType);
      const format = formatType.isStringLiteral() ? formatType.value : "json";
      for (const code of status) {
        results.push({ status: code, format, payloadType: dataType });
      }
    } else if (includeUntypedFallback) {
      results.push({ status: "200", format: "unknown", payloadType: undefined });
    }
  }

  return results;
}

function findTsConfig(startDir: string): string | undefined {
  let dir = resolve(startDir);
  while (true) {
    const candidate = resolve(dir, "tsconfig.json");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Creates (or incrementally updates) a `ts.Program` + `ts-json-schema-generator` context
 * pointed at `routes.gen.ts`.
 */
export function createTsAnalyzer(options: {
  routesGenPath: string;
  cwd: string;
  tsconfigPath?: string | undefined;
  previousProgram?: ts.Program | undefined;
}): TsAnalyzerContext {
  const tsconfigPath = options.tsconfigPath
    ? resolve(options.cwd, options.tsconfigPath)
    : findTsConfig(options.cwd);
  let rootNames: string[] = [options.routesGenPath];
  let compilerOptions: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  };

  if (tsconfigPath && existsSync(tsconfigPath)) {
    const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
    const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, dirname(tsconfigPath));
    rootNames = parsed.fileNames.includes(options.routesGenPath)
      ? parsed.fileNames
      : [...parsed.fileNames, options.routesGenPath];
    compilerOptions = { ...parsed.options, noEmit: true };
  }

  const program = ts.createProgram({
    rootNames,
    options: compilerOptions,
    ...(options.previousProgram ? { oldProgram: options.previousProgram } : {}),
  });
  const checker = program.getTypeChecker();

  const tsjConfig: TsjConfig = {
    tsProgram: program,
    skipTypeCheck: true,
    discriminatorType: "open-api",
    topRef: false,
    jsDoc: "extended",
  };
  const generator = createGenerator(tsjConfig);

  let routesType: ts.Type | undefined;
  let layoutsType: ts.Type | undefined;
  const genSource = program.getSourceFile(options.routesGenPath);
  if (genSource) {
    const genSymbol = checker.getSymbolAtLocation(genSource);
    const manifestSym = genSymbol
      ? checker.getExportsOfModule(genSymbol).find((s) => s.name === "routeManifest")
      : undefined;
    if (manifestSym) {
      const manifestType = checker.getTypeOfSymbol(manifestSym);
      routesType = walkTypePath(checker, manifestType, ["routes"]);
      layoutsType = walkTypePath(checker, manifestType, ["layouts"]);
    }
  }

  return {
    program,
    checker,
    routesType,
    layoutsType,
    convertType(type, components, routeLabel) {
      if (type.flags & EMPTY_TYPE_FLAGS) return undefined;
      try {
        const typeNode = checker.typeToTypeNode(type, undefined, ts.NodeBuilderFlags.NoTruncation);
        if (!typeNode) return undefined;
        const rawDraft07 = generator.createSchemaFromNodes([typeNode]);
        return convertToOpenAPISchema(rawDraft07 as any, {
          components: components as Record<string, any>,
        }) as OpenAPIV3_1.SchemaObject;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const location = routeLabel ? ` for ${routeLabel}` : "";
        console.warn(`[taserjs/openapi] Could not infer response schema${location}: ${reason}`);
        return {};
      }
    },
  };
}

export function getHandlerReturnType(
  analyzer: TsAnalyzerContext,
  canonicalPath: string,
  method: string,
): ts.Type | undefined {
  if (!analyzer.routesType) return undefined;
  return walkTypePath(analyzer.checker, analyzer.routesType, [
    canonicalPath,
    method,
    "route",
    "$Infer",
    "HandlerReturn",
  ]);
}

export function getMiddlewareReturnTypes(
  analyzer: TsAnalyzerContext,
  canonicalPath: string,
  method: string,
  layoutIds: readonly string[],
): ts.Type[] {
  const types: ts.Type[] = [];

  if (analyzer.layoutsType) {
    for (const layoutId of layoutIds) {
      const layoutResponses = walkTypePath(analyzer.checker, analyzer.layoutsType, [
        layoutId,
        "_responses",
      ]);
      if (layoutResponses) types.push(layoutResponses);
    }
  }

  if (analyzer.routesType) {
    const routeMwResponses = walkTypePath(analyzer.checker, analyzer.routesType, [
      canonicalPath,
      method,
      "route",
      "$Infer",
      "MiddlewareReturn",
    ]);
    if (routeMwResponses) types.push(routeMwResponses);
  }

  return types;
}
