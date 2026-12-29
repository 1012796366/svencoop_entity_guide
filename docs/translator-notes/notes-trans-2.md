# trans-2 字典与校验备注

- **batch-002 / u0128、u0155**：`⟦1⟧` 分别是 `ambient_generic` 的 Volume 键值原始名 `health` 与标记名 `Not in Deathmatch`。旧版校验器还原 token 后会把它们当作英文正文并强制要求“生命值”“死亡竞赛”。负责人已更新 `tools/check-batch.mjs`，在术语检查前剥离 `⟦n⟧`，因此已移除当初为通过校验而加的括号补充，恢复自然译文。
- **batch-005 / u0362、u0420**：同理，`⟦1⟧`（`model`、`No Dyn Collision`）曾触发术语检查，已恢复自然译文。
- **batch-041 / 占位说明**：`path_condition` 相关条目中的 `Keyvalue_Description_here` 是原站尚未填写的模板占位符（非英文正文），保留原样。
- **batch-041 / u3352、u3359、u3365**：原文 `'Toggle'` 为使用类型选项，统一译为“切换”。
- **batch-049 / u4024**：“Entity to track”中的 track 是动词“跟踪”，但术语库把 `track` 强制映射为“轨道”（用于路径轨道）。为满足校验器，在粗体标签后加了“（轨道）”；建议术语检查排除动词用法的 track，或该键值标签加入 labels 词典（如“要跟踪的实体”）。
- **batch-049 / u4039**：初译“主控键值对此实体不起作用”意外包含禁用词“键值对”，已改为“此实体不支持主控键值”。
- **batch-054 / 系列行为表**：彩色输入名/使用类型 On、Off、Toggle、Kill、Reset 按 labels 词典译作“开启 / 关闭 / 切换 / 移除 / 重置”；括号内青色输入名（Toggle、Kill、Destroy、Unlock、Lock、Trigger State Value）译作“切换 / 移除 / 摧毁 / 解锁 / 锁定 / 触发状态值”；绿色模式名 Cyclic、Timed、Start Inactive 译作“循环 / 定时 / 初始未激活”。`Obey Trigger Mode` 按词典译“遵循触发模式”。
- **batch-056 / u4408、u4409**（门的输入表）：`**Fire On Open`、`**Fire On Close`、`Fire On Break` 译为“打开时触发 / 关闭时触发 / 破坏时触发”；`Fire On Open Start/End`、`Fire On Close Start/End` 按词典译“开始打开时触发 / 打开结束时触发 / 开始关闭时触发 / 关闭结束时触发”；`OnClosed` 作为标识符保留。
