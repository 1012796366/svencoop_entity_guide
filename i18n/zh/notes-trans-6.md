# trans-6 备注（batch-003 / 028 / 033 / 042 / 052 / 055 / 058）

所有 7 个批次最终均为 `problems=0, warnings=0`。

## 旧校验器误报的清理（校验器修订后已全部还原为自然中文）

负责人修订 `tools/check-batch.mjs` 后，以下为迎合旧校验而写的生硬表述已清理并重跑通过：

- batch-028 u2254：`模糊地图的光照贴图` → `模糊光照贴图`（`light map` 不再被 `map` 误命中）。
- batch-033 u2662：`追踪此状态（记录其轨道）` → `追踪此状态`（`track` 不再强制）。
- batch-042 u3414：`函数行为与 ⟦1⟧ 相同` → `作用与 ⟦1⟧ 相同`（`functions the same as` 已豁免）。
- batch-052 u4246、batch-055 u4370：`播放轨道` → `播放音轨`（音频 track 按“音轨”翻译）。
- batch-058 u4594：`要播放的 ⟦2⟧ 轨道` → `要播放的 ⟦2⟧ 音轨`（CD 音轨）。
- batch-058 u4551：`这使它们在大多数情况下的渲染都毫无用处` → `在大多数情况下都会失效`（按原意）。
- batch-003 u0196、batch-058 u4565：保留 `激活者（!activator）`，读起来自然，且与界面中的 `激活者` 术语一致。
- 另：batch-028 u2279、u2289 先前为 token 存放的临时括注已在本轮之前移除，现分别为 `触发前等待` 与纯 token 标签。

## 标签与原文差异（仅记录，译文保持忠实）

- batch-042 u3418（`Respawn all inside`）的英文说明与 u3417（`Respawn all outside`）完全相同（都写的是 outside），疑为原文错误；译文按原文忠实翻译，未擅自改写，建议源站核对。
- batch-033 u2639 原文含游离的 `<unknown>` / `</unknown>` 标签，已按原顺序保留。
- batch-058 u4596 原文把 `<em>` 跨到整段，并出现字面标签 `'</em>'`；译文已严格保持原有标签顺序与数量（`<b><em></em></b></span><em><kbd></kbd>…</em>`）。
- batch-028 u2275 原文 “Sven co-op” 大小写不一致，译文统一写作专有名词 “Sven Co-op”。
- batch-033 u2696 原文语义较绕（`you can disable if player should belong to this privileged group`），译文按“禁用玩家造成伤害，即让玩家不享有这个特权群体”处理，建议源文复核。
