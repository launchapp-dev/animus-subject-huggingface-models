import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-huggingface-models";
const VERSION = "0.1.0";
const SUBJECT_KIND = "huggingface.model";
const DEFAULT_API_URL = "https://huggingface.co";
const DEFAULT_SORT = "downloads";
const DEFAULT_DIRECTION = -1;

interface Config {
  apiUrl: string;
  token?: string;
  search?: string;
  author?: string;
  filter?: string;
  pipelineTag?: string;
  library?: string;
  sort: string;
  direction: number;
  localQuery?: string;
  limit: number;
}

interface HuggingFaceSibling {
  rfilename?: string;
  size?: number;
  [key: string]: unknown;
}

interface HuggingFaceModel {
  _id?: string;
  id?: string;
  modelId?: string;
  author?: string | null;
  sha?: string;
  lastModified?: string | null;
  createdAt?: string | null;
  tags?: string[];
  pipeline_tag?: string | null;
  library_name?: string | null;
  downloads?: number;
  downloadsAllTime?: number;
  likes?: number;
  private?: boolean;
  gated?: boolean | string;
  disabled?: boolean;
  cardData?: Record<string, unknown>;
  siblings?: HuggingFaceSibling[];
  spaces?: string[];
  [key: string]: unknown;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readDirection(raw: string | undefined): number {
  if (!raw) return DEFAULT_DIRECTION;
  const value = Number.parseInt(raw, 10);
  return value === 1 ? 1 : DEFAULT_DIRECTION;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("HUGGINGFACE_API_URL"), DEFAULT_API_URL),
    token: optionalEnv("HUGGINGFACE_TOKEN"),
    search: optionalEnv("HUGGINGFACE_SEARCH"),
    author: optionalEnv("HUGGINGFACE_AUTHOR"),
    filter: optionalEnv("HUGGINGFACE_FILTER"),
    pipelineTag: optionalEnv("HUGGINGFACE_PIPELINE_TAG"),
    library: optionalEnv("HUGGINGFACE_LIBRARY"),
    sort: optionalEnv("HUGGINGFACE_SORT") ?? DEFAULT_SORT,
    direction: readDirection(optionalEnv("HUGGINGFACE_DIRECTION")),
    localQuery: optionalEnv("HUGGINGFACE_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("HUGGINGFACE_LIMIT"), 25, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function encodeRepoPath(value: string): string {
  return value.split("/").map(encodePart).join("/");
}

function modelKey(model: HuggingFaceModel): string {
  return String(model.modelId ?? model.id ?? "").trim();
}

function modelAuthor(model: HuggingFaceModel): string | undefined {
  const explicit = typeof model.author === "string" && model.author.trim() ? model.author.trim() : undefined;
  if (explicit) return explicit;
  const modelId = modelKey(model);
  const slash = modelId.indexOf("/");
  return slash > 0 ? modelId.slice(0, slash) : undefined;
}

function modelSubjectId(model: HuggingFaceModel): string {
  return `${SUBJECT_KIND}:${encodePart(modelKey(model))}`;
}

function parseModelSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const modelId = decodePart(raw).trim();
  if (!modelId || /\s/.test(modelId)) throw new Error(`expected id '${SUBJECT_KIND}:<encoded-model-id>', got '${id}'`);
  return modelId;
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const label = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return label ? label.slice(0, maxLength) : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry)).filter(Boolean) : [];
}

function licenseFromModel(model: HuggingFaceModel): string | undefined {
  const tagLicense = (model.tags ?? []).find((tag) => tag.startsWith("license:"))?.slice("license:".length);
  if (tagLicense) return tagLicense;
  const cardLicense = model.cardData?.license;
  return typeof cardLicense === "string" && cardLicense.trim() ? cardLicense.trim() : undefined;
}

function isGated(model: HuggingFaceModel): boolean {
  return model.gated !== undefined && model.gated !== false && model.gated !== "false";
}

function nativeStatus(model: HuggingFaceModel): string {
  if (model.disabled) return "disabled";
  if (model.private) return "private";
  if (isGated(model)) return "gated";
  return "public";
}

function statusFromModel(model: HuggingFaceModel): SubjectStatus {
  return nativeStatus(model) === "public" ? "done" : "blocked";
}

function priorityFromModel(model: HuggingFaceModel): number {
  if (statusFromModel(model) === "blocked") return 5;
  const downloads = model.downloads ?? 0;
  if (downloads >= 1_000_000) return 2;
  if (downloads >= 100_000) return 3;
  return 4;
}

function labelsFromModel(config: Config, model: HuggingFaceModel): string[] {
  const labels = new Set<string>(["huggingface", "model", nativeStatus(model)]);
  const author = normalized(modelAuthor(model));
  const pipelineTag = normalized(model.pipeline_tag);
  const libraryName = normalized(model.library_name);
  const license = normalized(licenseFromModel(model));
  if (author) labels.add(`author:${author}`);
  if (pipelineTag) labels.add(`task:${pipelineTag}`);
  if (libraryName) labels.add(`library:${libraryName}`);
  if (license) labels.add(`license:${license}`);
  if (config.search) labels.add(`search:${normalized(config.search) ?? "configured"}`);
  if (config.filter) labels.add(`filter:${normalized(config.filter) ?? "configured"}`);
  for (const tag of (model.tags ?? []).slice(0, 12)) {
    const label = normalized(tag);
    if (label) labels.add(`tag:${label}`);
  }
  return [...labels];
}

function modelUrl(config: Config, model: HuggingFaceModel): string | undefined {
  const key = modelKey(model);
  if (!key) return undefined;
  return `${config.apiUrl}/${encodeRepoPath(key)}`;
}

function subjectFromModel(config: Config, model: HuggingFaceModel, fetchedAt = new Date().toISOString()): Subject {
  const key = modelKey(model);
  const createdAt = toIso(model.createdAt) ?? toIso(model.lastModified) ?? fetchedAt;
  const updatedAt = toIso(model.lastModified) ?? createdAt;
  const pipeline = model.pipeline_tag ? ` for ${model.pipeline_tag}` : "";
  const description = `Hugging Face model ${key}${pipeline}. Downloads: ${model.downloads ?? 0}; likes: ${model.likes ?? 0}.`;
  return {
    id: modelSubjectId(model),
    kind: SUBJECT_KIND,
    title: key || "Hugging Face model",
    description,
    status: statusFromModel(model),
    created_at: createdAt,
    updated_at: updatedAt,
    labels: labelsFromModel(config, model),
    assignee: modelAuthor(model),
    url: modelUrl(config, model),
    native_status: nativeStatus(model),
    priority: priorityFromModel(model),
    custom: {
      model_id: key,
      author: modelAuthor(model),
      pipeline_tag: model.pipeline_tag,
      library_name: model.library_name,
      downloads: model.downloads,
      downloads_all_time: model.downloadsAllTime,
      likes: model.likes,
      tags: model.tags,
      license: licenseFromModel(model),
      created_at: model.createdAt,
      last_modified: model.lastModified,
      gated: model.gated,
      private: model.private,
      disabled: model.disabled,
      sha: model.sha,
      siblings_count: model.siblings?.length,
      spaces: model.spaces,
      card_datasets: stringArray(model.cardData?.datasets),
      card_language: stringArray(model.cardData?.language),
      raw: model,
    },
  };
}

function textMatches(value: string | undefined, needle: string): boolean {
  return (value ?? "").toLowerCase().includes(needle.toLowerCase());
}

function hasTag(model: HuggingFaceModel, needle: string): boolean {
  return (model.tags ?? []).some((tag) => textMatches(tag, needle));
}

function matchesConfiguredFilters(config: Config, model: HuggingFaceModel): boolean {
  if (config.author && !textMatches(modelAuthor(model), config.author)) return false;
  if (config.pipelineTag && !textMatches(model.pipeline_tag ?? undefined, config.pipelineTag)) return false;
  if (config.library && !textMatches(model.library_name ?? undefined, config.library) && !hasTag(model, config.library)) return false;
  if (config.filter && !hasTag(model, config.filter)) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    modelKey(model),
    modelAuthor(model),
    model.pipeline_tag,
    model.library_name,
    licenseFromModel(model),
    String(model.downloads ?? ""),
    String(model.likes ?? ""),
    ...(model.tags ?? []),
    ...(model.spaces ?? []),
    ...stringArray(model.cardData?.datasets),
    ...stringArray(model.cardData?.language),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, model: HuggingFaceModel, params: SubjectListParams): boolean {
  if (!modelKey(model) || !matchesConfiguredFilters(config, model)) return false;
  const subject = subjectFromModel(config, model);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

class HuggingFaceModelsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
    };
    if (this.config.token) headers.Authorization = `Bearer ${this.config.token}`;
    const response = await fetch(url, { headers });
    const text = await response.text();
    if (!response.ok) throw new Error(`Hugging Face Hub API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<HuggingFaceModel[]> {
    return await this.requestJson<HuggingFaceModel[]>("/api/models", {
      limit: this.config.limit,
      search: this.config.search,
      author: this.config.author,
      filter: this.config.filter,
      pipeline_tag: this.config.pipelineTag,
      library: this.config.library,
      sort: this.config.sort,
      direction: this.config.direction,
      full: true,
    });
  }

  async get(id: string): Promise<HuggingFaceModel> {
    const model = await this.requestJson<HuggingFaceModel>(`/api/models/${encodeRepoPath(id)}`);
    if (!modelKey(model)) throw new Error(`Hugging Face model not found: ${id}`);
    return model;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: HuggingFaceModelsClient; config: Config } | null = null;
  const runtime = (): { client: HuggingFaceModelsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new HuggingFaceModelsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const models = (await client.list()).slice(0, listLimit(params, config.limit));
      return {
        subjects: models.filter((model) => matchesFilters(config, model, params)).map((model) => subjectFromModel(config, model)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromModel(config, await client.get(parseModelSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["public", "gated", "private", "disabled"],
        status_dispatch_hints: [
          { native_status: "public", status: "done" },
          { native_status: "gated", status: "blocked" },
          { native_status: "private", status: "blocked" },
          { native_status: "disabled", status: "blocked" },
        ],
        custom_fields: [
          "model_id",
          "author",
          "pipeline_tag",
          "library_name",
          "downloads",
          "downloads_all_time",
          "likes",
          "tags",
          "license",
          "created_at",
          "last_modified",
          "gated",
          "private",
          "disabled",
          "sha",
          "siblings_count",
          "spaces",
          "card_datasets",
          "card_language",
          "raw",
        ],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  HuggingFaceModelsClient,
  isGated,
  labelsFromModel,
  licenseFromModel,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  modelAuthor,
  modelKey,
  modelSubjectId,
  nativeStatus,
  parseModelSubjectId,
  priorityFromModel,
  statusFromModel,
  subjectFromModel,
  toIso,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Hugging Face models subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "HUGGINGFACE_SEARCH", description: "Optional model search query sent to the Hub API.", required: false },
    { name: "HUGGINGFACE_AUTHOR", description: "Optional model author or organization filter.", required: false },
    { name: "HUGGINGFACE_FILTER", description: "Optional Hub tag filter such as license:apache-2.0.", required: false },
    { name: "HUGGINGFACE_PIPELINE_TAG", description: "Optional pipeline task filter such as text-generation.", required: false },
    { name: "HUGGINGFACE_LIBRARY", description: "Optional model library filter such as transformers.", required: false },
    { name: "HUGGINGFACE_SORT", description: `Optional sort field. Defaults to ${DEFAULT_SORT}.`, required: false },
    { name: "HUGGINGFACE_DIRECTION", description: "Optional sort direction, 1 ascending or -1 descending. Defaults to -1.", required: false },
    { name: "HUGGINGFACE_API_URL", description: `Optional Hugging Face Hub base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "HUGGINGFACE_TOKEN", description: "Optional Hugging Face token for authenticated requests or higher rate limits.", required: false, sensitive: true },
    { name: "HUGGINGFACE_LOCAL_QUERY", description: "Optional local text query applied to models after fetch.", required: false },
    { name: "HUGGINGFACE_LIMIT", description: "Optional maximum model count from 1 to 100. Defaults to 25.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
