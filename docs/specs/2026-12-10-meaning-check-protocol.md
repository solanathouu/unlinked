# Protocol: the critic checks meaning, not only counts and paths (2026-12-10)

Written and committed before the code ran on any question. Results go to `eval/results/meaning-check.json` (`node eval/meaning-check.ts`).

## Why

The critic (`core/brief.ts`, `verifyBrief`) replays every sentence in the graph: paths, counts, years, cited works, named concepts. It does not read what the cited sources say. A context-free jury found a sentence it marks replayed whose own source points the other way: in the recorded fish oil example, lead 1 proposes that fish oil could help Raynaud's disease through a prostacyclin pathway and cites a 1983 rat study in which fish oil lowers prostacyclin production (prostacyclin is a vasodilator). This case was seen before this protocol; it is reported, never counted as evidence that the check works.

## The check

- After the mechanical replay, one call to `claude-haiku-5-5` (the agents' model) per answer judges every sentence against its sources: the works the sentence cites (`work_ids`), or, when it cites none, the evidence works of its cited paths (title and abstract sentence, as in the writer's pack), plus the path's counts.
- Verdict per sentence: **supported** (the sources state it or directly imply it), **contradicted** (a source states the opposite, including the direction of an effect), **not addressed** (the sources neither support nor contradict it, as for a hypothesis). With a one-sentence reason and the work ids it relied on. Structured JSON output.
- A contradicted sentence is struck, like a sentence whose count fails, with the reason shown. Supported and not addressed change nothing.
- Recorded runs keep the verdicts (`claim:meaning` events in `data/traces/`), so keyless replays show them; the mechanical checks are replayed live as before, the meaning verdicts are the recorded ones and the page says so.
- Without an Anthropic key there is no meaning check (the keyless path has no LLM).

## Measurement

1. **Stress set.** The 12 questions of `scripts/stress-agents.ts`, live, method v2d, with the meaning check: per question, every sentence's verdict and reason; totals of supported, contradicted and not addressed; every contradicted sentence listed with its source text.
2. **Stability.** Every judged sentence of the stress set is judged a second time, same prompt and model, independently. Reported: agreement on the verdict, and on "contradicted" (sentences contradicted in either pass, and in both).
3. **The three recorded examples.** Their recorded sentences and sources are judged once, and the verdicts are reported (the fish oil lead above included).

There is no ground truth for the verdicts: the measure is their distribution, their stability, and the list of strikes, which a reader can check against the quoted sources.

## Adoption rule, fixed now

The check strikes contradicted sentences by default if the two passes agree on the verdict for at least 80% of the stress-set sentences. Otherwise the verdict is shown next to each sentence but strikes nothing. Either way every figure above is reported in README.

## Cost guard

About 0.001 USD per judgement call; the 12 stress runs about 0.04 USD in all with the agents. Within the 2 USD cap for the remaining work.

## Results (2026-12-10, `eval/results/meaning-check.json`)

- Stress set: 9 of 12 questions answered; "What is the meaning of life?" declined, "fish oil" and "What could make lithium-ion batteries safer?" stopped (the planner named one literature). 54 of 54 sentences judged: 28 supported, 0 contradicted, 26 not addressed. 0.03791 USD.
- Stability: the two passes agree on 43 of 54 verdicts, 0.796. No sentence was contradicted in either pass.
- Adoption: 0.796 is under the 0.80 fixed above, so **the verdicts are shown next to each sentence and strike nothing** (`MEANING_STRIKES = false` in `core/meaning.ts`).
- The recorded examples: the fish oil lead that motivated this protocol is not caught. Its hypothesis sentence cites the Raynaud side's works, which do not mention fish oil, so it is judged not addressed; its evidence sentence ("fish oil lowers prostacyclin production") is judged supported, which is true of the sentence. The check reads each sentence against its own sources; it does not reason across the two sentences of a lead.
