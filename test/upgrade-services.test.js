import test from "node:test";
import assert from "node:assert/strict";
import { discoverKeys } from "../server/ai/keyRegistry.js";
import { validateVisionInput, normalizeVisionResult } from "../server/ai/vision.js";
import { validateTtsInput } from "../server/ai/tts.js";
import { cropRect, fitOutputSize } from "../src/studio/imageEditor.js";
import { localPromptEnhance } from "../src/studio/promptEnhance.js";
import { pollinationsUrl } from "../src/services/pollinations.js";
import { createKaggleJobRecord, transitionKaggleJob } from "../server/ai/kaggleJobs.js";
import { submitKaggleKernel } from "../server/ai/kaggleJobs.js";
import { segmentsToSrt, segmentsToVtt, chooseWhisperModel } from "../src/studio/stt.js";

test("per-key quota group mappings override provider defaults", () => {
  const keys = discoverKeys({
    GROQ_API_KEY: "a", GROQ_API_KEY1: "b",
    GROQ_QUOTA_GROUP: "shared", GROQ_QUOTA_GROUP1: "team-a",
    AI_KEY_GROUPS: JSON.stringify({ "groq:1": "team-b" })
  }, "groq");
  assert.equal(keys[0].quotaGroup, "account:shared");
  assert.equal(keys[1].quotaGroup, "account:team-b");
});

test("vision input requires an inline supported MIME and is normalized", () => {
  assert.equal(validateVisionInput({ image: { mimeType: "text/plain", data: "abc" } }), null);
  const input = validateVisionInput({ prompt: "Describe", image: { mimeType: "image/png", data: "AAAA" } });
  assert.equal(input.messages[0].images[0].mimeType, "image/png");
  assert.equal(normalizeVisionResult({ description: "Scene", tags: ["scene"] }, "gemini", "model").provider, "gemini");
});

test("TTS validates known catalog voices and controls", () => {
  assert.ok(validateTtsInput({ text: "مرحبا", voice: "ar-MA-JamalNeural", rate: 10 }));
  assert.equal(validateTtsInput({ text: "hello", voice: "not-real" }), null);
});

test("crop calculations preserve aspect and focal position", () => {
  assert.deepEqual(cropRect(1920, 1080, 16 / 9, "top"), { x: 0, y: 0, width: 1920, height: 1080 });
  const square = cropRect(1920, 1080, 1, "center");
  assert.equal(square.width, square.height);
  assert.deepEqual(fitOutputSize(1080, 1080, 512, 512), { width: 512, height: 512 });
  assert.deepEqual(fitOutputSize(1920, 1080, 1280, 720), { width: 1280, height: 720 });
  assert.deepEqual(fitOutputSize(1920, 1080, 720, 1280), { width: 720, height: 1280 });
});

test("local prompt enhancement consumes no provider and Pollinations URL is direct", () => {
  assert.match(localPromptEnhance("sunset"), /cinematic/);
  const result = pollinationsUrl("sunset", { width: 1280, height: 720 });
  assert.equal(new URL(result.url).origin, "https://image.pollinations.ai");
});

test("Kaggle jobs have persistent lifecycle transitions", () => {
  const job = createKaggleJobRecord({ prompt: "create a city", requestId: "req-1" });
  assert.equal(job.state, "queued");
  assert.equal(transitionKaggleJob(job, "running").state, "running");
});

test("Kaggle submission uses server credentials and reports upstream errors", async (t) => {
  const env = {
    KAGGLE_USERNAME: "galaxa",
    KAGGLE_KEY: "server-key",
    KAGGLE_KERNEL_SLUG: "video-worker",
    KAGGLE_API_BASE: "https://kaggle.example.test/api/v1"
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(String(url), "https://kaggle.example.test/api/v1/kernels/push");
    assert.match(init.headers.authorization, /^Basic /);
    assert.equal(JSON.parse(init.body).requestId, "req-kaggle");
    return Response.json({ status: "queued" });
  });
  const submitted = await submitKaggleKernel(env, { prompt: "cinematic ocean", requestId: "req-kaggle" });
  assert.equal(submitted.kernel, "galaxa/video-worker");

  await assert.rejects(submitKaggleKernel({}, { prompt: "x" }), /kaggle_not_configured/);
});

test("Whisper model strategy and subtitle formats are deterministic", () => {
  assert.equal(chooseWhisperModel({ webGpu: true }), "onnx-community/whisper-small");
  assert.equal(chooseWhisperModel({ webGpu: false }), "onnx-community/whisper-base");
  assert.equal(chooseWhisperModel({ webGpu: false, memoryOk: false }), "onnx-community/whisper-tiny");
  const segments = [{ start: 0, end: 1.25, text: "مرحبا" }];
  assert.match(segmentsToSrt(segments), /00:00:00,000 --> 00:00:01,250/);
  assert.match(segmentsToVtt(segments), /^WEBVTT\n\n00:00:00\.000 --> 00:00:01\.250/);
});
