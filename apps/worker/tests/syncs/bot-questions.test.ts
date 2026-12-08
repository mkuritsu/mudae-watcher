import type { BotAnswer } from "@mudae-watcher/service-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { BotQuestions } from "../../src/syncs/bot-questions.ts";

const answer: BotAnswer = { kind: "member", member: null };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("BotQuestions", () => {
  it("resolves a question with the bot's reply to it", async () => {
    const questions = new BotQuestions();
    const sent: Array<string> = [];

    const asked = questions.ask((id) => sent.push(id) > 0, 1000);
    const other = questions.ask((id) => sent.push(id) > 0, 1000);
    questions.answer({ type: "reply", id: sent[0] ?? "", answer });

    await expect(asked).resolves.toEqual(answer);
    expect(new Set(sent).size).toBe(2);
    vi.advanceTimersByTime(1000);
    await expect(other).resolves.toBeNull();
  });

  it("gives up on a question it could not send", async () => {
    const questions = new BotQuestions();

    await expect(questions.ask(() => false, 1000)).resolves.toBeNull();
  });

  it("gives up when the bot takes too long, and ignores its late reply", async () => {
    const questions = new BotQuestions();
    let questionId = "";

    const asked = questions.ask((id) => {
      questionId = id;
      return true;
    }, 1000);
    vi.advanceTimersByTime(1000);
    questions.answer({ type: "reply", id: questionId, answer });

    await expect(asked).resolves.toBeNull();
  });
});
