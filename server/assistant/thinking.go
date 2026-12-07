package assistant

import "strings"

// 对话里「思考过程」的显示口径。
//
// 思考模型（qwen3、deepseek-r1 这类）会把思维链单独返回，正式回答另放一段。
// 三种模式只决定「服务端怎么对待这段思维链、面板给不给看」：
//
//   - off   只有对话：思维链直接丢掉，面板只看得到正式回答；
//   - brief 简洁思考（默认）：只留开头一小段，当一行小字附在回答下面；
//   - full  详细思考过程：整段思维链都给面板，折叠在「思考过程」里。
//
// **不向上游发任何旗标**：各家的「少想一点」开关（Ollama 的 think、
// OpenAI 的 reasoning_effort）行为不一，实测同一句话的思维链长度在开关之间
// 随机波动（4B 模型 1000–2100 字），既省不了时间也会让回答质量忽好忽坏。
// 所以这里只谈展示，界面文案也照实说「模型仍然会先想」。
const (
	ThinkingOff   = "off"
	ThinkingBrief = "brief"
	ThinkingFull  = "full"

	defaultThinkingMode = ThinkingBrief

	// brief 模式最多留多少字：一行小字够用就行，太长会把正式回答挤下去。
	briefThinkingRunes = 120
)

// thinkingModeOptions 是后台下拉与面板按钮的取值，顺序即展示顺序。
var thinkingModeOptions = []string{ThinkingOff, ThinkingBrief, ThinkingFull}

// normalizeThinkingMode 把任意输入归一化：认不出的一律退回默认（简洁思考）。
// 值来自配置或前端，两处都可能写脏，不在这里报错——顶多退回默认。
func normalizeThinkingMode(value string) string {
	v := strings.TrimSpace(value)
	for _, opt := range thinkingModeOptions {
		if v == opt {
			return opt
		}
	}
	return defaultThinkingMode
}

// validThinkingMode 判断取值是否是三个支持的档位（保存时用：值不合法要报错，
// 不像 loadSettings 那样静默退回默认）。
func validThinkingMode(value string) bool {
	for _, opt := range thinkingModeOptions {
		if value == opt {
			return true
		}
	}
	return false
}

// thinkingPayload 按模式裁出这一轮回给面板的思维链。truncated 表示「这段是
// 掐头去尾的」，面板据此在行尾加个省略号，不假装完整。
func thinkingPayload(mode, reasoning string) (text string, truncated bool) {
	reasoning = strings.TrimSpace(reasoning)
	switch normalizeThinkingMode(mode) {
	case ThinkingOff:
		return "", false
	case ThinkingFull:
		return reasoning, false
	default:
		flat := strings.Join(strings.Fields(reasoning), " ")
		runes := []rune(flat)
		if len(runes) <= briefThinkingRunes {
			return flat, false
		}
		return string(runes[:briefThinkingRunes]), true
	}
}

// ---- 思考度（真正发给上游的思考强度）----
//
// 与上面的「思考过程显示」分开：
//   - 显示口径只决定服务端把思维链裁多少给面板；
//   - 思考度决定要不要让模型先想、以及给上游什么强度。
//
// 本机 Ollama 的 OpenAI 兼容接口认 reasoning_effort:"none"（实测能关掉思考，
// 见 2026-12-07 对 qwen3.5:4b 的验证）；low/medium/high 由各家决定是否支持，
// 不支持的会忽略。为了兼容不支持强度的模型，关掉思考时还会在系统提示词里
// 明确要求「不要输出思考过程，直接回答」。
const (
	ThinkingEffortOff    = "off"
	ThinkingEffortLow    = "low"
	ThinkingEffortMedium = "medium"
	ThinkingEffortHigh   = "high"

	defaultThinkingEffort = ThinkingEffortMedium
)

// thinkingEffortOptions 顺序即界面顺序：关 / 低 / 中 / 高。
var thinkingEffortOptions = []string{
	ThinkingEffortOff,
	ThinkingEffortLow,
	ThinkingEffortMedium,
	ThinkingEffortHigh,
}

func normalizeThinkingEffort(value string) string {
	v := strings.TrimSpace(strings.ToLower(value))
	for _, opt := range thinkingEffortOptions {
		if v == opt {
			return opt
		}
	}
	return defaultThinkingEffort
}

func validThinkingEffort(value string) bool {
	v := strings.TrimSpace(strings.ToLower(value))
	for _, opt := range thinkingEffortOptions {
		if v == opt {
			return true
		}
	}
	return false
}

// thinkingEffortInstruction 是追加到系统提示词里的「思考度」口径。
// 关掉时额外要求直接给答案，避免上游不认 reasoning_effort 的模型仍然先想一大段。
func thinkingEffortInstruction(effort string) string {
	switch normalizeThinkingEffort(effort) {
	case ThinkingEffortOff:
		return "思考度：关。不要输出思考过程，直接给出最终回答。"
	case ThinkingEffortLow:
		return "思考度：低。只在必要时快速判断，不要展开长篇推理。"
	case ThinkingEffortHigh:
		return "思考度：高。先充分思考所有约束、边界与易错点，再给出结论。"
	default:
		// 中档是默认行为，不再额外加提示词，避免影响既有回答。
		return ""
	}
}
