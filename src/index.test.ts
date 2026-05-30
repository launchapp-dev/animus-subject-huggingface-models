import { describe, expect, it } from "vitest";
import {
  isGated,
  labelsFromModel,
  licenseFromModel,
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
} from "./index";

const config = {
  apiUrl: "https://huggingface.co",
  sort: "downloads",
  direction: -1,
  limit: 25,
};

const model = {
  id: "google-bert/bert-base-uncased",
  modelId: "google-bert/bert-base-uncased",
  author: null,
  sha: "86b5e0934494bd15c9632b12f734a8a67f723594",
  pipeline_tag: "fill-mask",
  library_name: "transformers",
  downloads: 69_811_253,
  likes: 2668,
  createdAt: "2022-03-02T23:29:04.000Z",
  lastModified: "2024-02-19T11:06:12.000Z",
  private: false,
  gated: false,
  tags: ["transformers", "pytorch", "fill-mask", "en", "license:apache-2.0", "endpoints_compatible"],
  siblings: [{ rfilename: "config.json", size: 570 }],
  cardData: {
    language: ["en"],
    datasets: ["bookcorpus", "wikipedia"],
  },
};

describe("Hugging Face model helpers", () => {
  it("builds ids", () => {
    expect(modelKey(model)).toBe("google-bert/bert-base-uncased");
    expect(modelAuthor(model)).toBe("google-bert");
    expect(modelSubjectId(model)).toBe("huggingface.model:google-bert%2Fbert-base-uncased");
    expect(parseModelSubjectId("huggingface.model:google-bert%2Fbert-base-uncased")).toBe("google-bert/bert-base-uncased");
    expect(parseModelSubjectId("google-bert%2Fbert-base-uncased")).toBe("google-bert/bert-base-uncased");
    expect(() => parseModelSubjectId("huggingface.model:not valid")).toThrow(/expected id/);
  });

  it("maps records to subjects", () => {
    const subject = subjectFromModel(config, model, "2026-05-30T15:20:00Z");
    expect(subject.id).toBe("huggingface.model:google-bert%2Fbert-base-uncased");
    expect(subject.kind).toBe("huggingface.model");
    expect(subject.title).toBe("google-bert/bert-base-uncased");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("public");
    expect(subject.assignee).toBe("google-bert");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://huggingface.co/google-bert/bert-base-uncased");
    expect(subject.custom?.model_id).toBe("google-bert/bert-base-uncased");
    expect(subject.custom?.license).toBe("apache-2.0");
    expect(subject.custom?.card_datasets).toEqual(["bookcorpus", "wikipedia"]);
  });

  it("extracts model state", () => {
    expect(licenseFromModel(model)).toBe("apache-2.0");
    expect(isGated(model)).toBe(false);
    expect(isGated({ ...model, gated: "manual" })).toBe(true);
    expect(nativeStatus(model)).toBe("public");
    expect(nativeStatus({ ...model, gated: "manual" })).toBe("gated");
    expect(nativeStatus({ ...model, private: true })).toBe("private");
    expect(nativeStatus({ ...model, disabled: true })).toBe("disabled");
    expect(statusFromModel(model)).toBe("done");
    expect(statusFromModel({ ...model, gated: "manual" })).toBe("blocked");
    expect(priorityFromModel({ ...model, downloads: 101_000 })).toBe(3);
    expect(priorityFromModel({ ...model, downloads: 999 })).toBe(4);
  });

  it("labels and filters records", () => {
    expect(labelsFromModel(config, model)).toEqual([
      "huggingface",
      "model",
      "public",
      "author:google-bert",
      "task:fill-mask",
      "library:transformers",
      "license:apache-2-0",
      "tag:transformers",
      "tag:pytorch",
      "tag:fill-mask",
      "tag:en",
      "tag:license-apache-2-0",
      "tag:endpoints-compatible",
    ]);
    expect(matchesConfiguredFilters({ ...config, author: "google" }, model)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, pipelineTag: "text-generation" }, model)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, library: "transformers" }, model)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, filter: "license:apache" }, model)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "bookcorpus" }, model)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "fill-mask" }, model)).toBe(true);
    expect(matchesFilters(config, model, { labels_all: ["huggingface", "task:fill-mask"] })).toBe(true);
  });

  it("normalizes timestamps", () => {
    expect(toIso("2024-02-19T11:06:12.000Z")).toBe("2024-02-19T11:06:12.000Z");
    expect(toIso(null)).toBeUndefined();
  });
});
