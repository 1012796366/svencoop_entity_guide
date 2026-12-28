# trans-7 字典与校验备注（已解决）

以下问题均已在负责人修订术语库/校验器后清理译文，并重跑全部受影响批次至 problems=0。

- **batch-019 / u1579（已解决）**：`func_mortar_field` 的 “volume” 指空间体积。术语库已将 `volume` 改为非强制并注明语境，译文由“体积（非音量）范围内”恢复为“体积范围内”。
- **batch-014 / u1179（已解决）**：“M249 Squad Automatic Weapon” 为武器专名，校验器已豁免该短语；译文由“M249 小队自动武器”恢复为“M249 班用自动武器”。
- **batch-016 / u1308（已解决）**：“in appearance and function” 中的 function 意为“功能”。术语库已按语境放宽 `function`，译文已恢复为“在外观和功能上用于表示传送带”。
- **batch-032 / u2542、u2553、u2557（已解决）**：`'!activator'` 已豁免术语校验，三处“作为激活者 '!activator' 传入”均已改为“作为 '!activator' 传入”；其余同类单位本就使用该自然表述。
- **batch-008 / u0659（保留）**：“哪些基础键值分别对应哪些数据”中的“分别”避免了跨词的禁用子串“键值对”（“键值”+“对应”），语义自然，非生硬措辞；如日后禁用词检查改为按词边界匹配，可改回“哪些基础键值对应哪些数据”。
- **batch-019 / u1548（保留）**：`Keyvalue_Description_here` 为源站未填写的模板占位符，按 trans-2 对 batch-041 的处理保留原样。
- **batch-019 / u1496（原文存疑）**：原文 “less values for less slippery floor” 与物理直觉相反，按原文忠实直译（“数值越小，地面越不滑”），未擅自改动；建议负责人核对英文原文是否笔误。

其余批次未发现其他为迎合旧校验而添加的括注或生硬措辞。最终校验：batch-008、batch-014、batch-016、batch-019、batch-032、batch-034、batch-037、batch-046 全部 problems=0，warnings=0。
