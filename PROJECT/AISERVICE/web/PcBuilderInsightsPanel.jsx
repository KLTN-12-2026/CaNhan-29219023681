import { useState } from "react";
import { reviewBuildWithGemini } from "@store/services/api.js";
import { formatPrice } from "@store/utils/format.js";
import "./pc-builder-uc08.css";

function statusClass(status) {
  if (status === "ERROR") return "is-error";
  if (status === "WARNING") return "is-warn";
  return "is-pass";
}

function statusLabel(status) {
  if (status === "ERROR") return "Xung đột";
  if (status === "WARNING") return "Lưu ý";
  return "Đạt chuẩn";
}

export function PcBuilderInsightsPanel({ partsList, fourLayerReport }) {
  const [useCase, setUseCase] = useState("Gaming");
  const [resolution, setResolution] = useState("1440p");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiReview, setAiReview] = useState(null);

  async function handleRunAiReview() {
    if (!partsList.length) return;
    setAiLoading(true);
    setAiError("");
    try {
      const data = await reviewBuildWithGemini({
        parts: partsList,
        useCase,
        targetResolution: resolution,
      });
      setAiReview(data?.review || null);
    } catch (err) {
      setAiError(
        err?.message ||
          "Không thể gọi Gemini API lúc này. Kết quả 4-Layer Compatibility Engine phía trên vẫn hoàn toàn chính xác.",
      );
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="uc8-panel-stack">
      {/* 4-Layer Compatibility Engine Card */}
      <section className="uc8-card" aria-label="4-Layer Compatibility Engine">
        <div className="uc8-card-head">
          <div>
            <h2>4-Layer Compatibility Engine</h2>
            <p>Kiểm tra tự động theo thời gian thực qua 4 tầng phần cứng chuyên sâu</p>
          </div>
          <div className="uc8-head-badges">
            <span className="uc8-watt-chip">
              ⚡ TDP ~<strong>{fourLayerReport.estimatedWattage}W</strong> · PSU ≥{" "}
              <strong>{fourLayerReport.recommendedPsuWatt}W</strong>
            </span>
            <span className={`uc8-pill ${statusClass(fourLayerReport.overallStatus)}`}>
              {statusLabel(fourLayerReport.overallStatus)}
            </span>
          </div>
        </div>

        {fourLayerReport.missingRequiredSlots.length > 0 && (
          <div className="uc8-missing-bar">
            <strong>Linh kiện bắt buộc còn thiếu:</strong>{" "}
            {fourLayerReport.missingRequiredSlots.join(", ")}
          </div>
        )}

        <div className="uc8-layers-grid">
          {fourLayerReport.layers.map((layer) => (
            <div key={layer.layer} className={`uc8-layer-box ${statusClass(layer.status)}`}>
              <div className="uc8-layer-head">
                <strong>{layer.name}</strong>
                <span className={`uc8-pill ${statusClass(layer.status)}`}>
                  {statusLabel(layer.status)}
                </span>
              </div>
              <ul className="uc8-findings-list">
                {layer.findings.map((finding, idx) => (
                  <li key={idx} className={statusClass(finding.severity)}>
                    <span>{finding.message}</span>
                    {finding.suggestion && (
                      <small className="uc8-suggestion">→ Gợi ý: {finding.suggestion}</small>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Gemini API Hardware Review Card */}
      <section className="uc8-card uc8-ai-card" aria-label="Phân tích và tối ưu bằng Gemini AI">
        <div className="uc8-card-head">
          <div>
            <h2>Phân tích &amp; Tối ưu bằng AI (Gemini)</h2>
            <p>Đánh giá nghẽn cổ chai CPU/GPU, cân đối ngân sách và gợi ý nâng cấp thực tế</p>
          </div>
          <div className="uc8-ai-controls">
            <select
              value={useCase}
              onChange={(e) => setUseCase(e.target.value)}
              aria-label="Nhu cầu sử dụng"
            >
              <option value="Gaming">Gaming AAA / eSports</option>
              <option value="Đồ họa 3D / Render">Đồ họa 3D / Render</option>
              <option value="Văn phòng / Đa nhiệm">Văn phòng / Đa nhiệm</option>
              <option value="AI / Machine Learning">AI / Machine Learning</option>
            </select>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              aria-label="Độ phân giải mục tiêu"
            >
              <option value="1080p">Full HD (1080p)</option>
              <option value="1440p">2K (1440p)</option>
              <option value="4K">4K UHD (2160p)</option>
            </select>
            <button
              type="button"
              className="uc8-btn-ai"
              disabled={aiLoading || partsList.length === 0}
              onClick={handleRunAiReview}
            >
              {aiLoading ? "Đang phân tích…" : "✦ Phân tích & Tối ưu bằng AI"}
            </button>
          </div>
        </div>

        {aiError && <div className="uc8-ai-notice is-warn">{aiError}</div>}

        {aiReview && (
          <div className="uc8-ai-result">
            {aiReview.fallbackNotice && (
              <div className="uc8-ai-notice is-info">{aiReview.fallbackNotice}</div>
            )}

            <div className="uc8-ai-top">
              <div className="uc8-score-ring">
                <strong>{aiReview.overallScore}</strong>
                <span>/10</span>
              </div>
              <div className="uc8-ai-summary">
                <div className="uc8-ai-provider">{aiReview.provider}</div>
                <p><strong>Tổng quan:</strong> {aiReview.summary}</p>
                <p><strong>Phân tích Bottleneck:</strong> {aiReview.bottleneckAnalysis}</p>
              </div>
            </div>

            {aiReview.useCaseFit && (
              <div className="uc8-fit-grid">
                <div>
                  <span>Gaming</span>
                  <strong>{aiReview.useCaseFit.gaming}</strong>
                </div>
                <div>
                  <span>Đồ họa / Render</span>
                  <strong>{aiReview.useCaseFit.graphics}</strong>
                </div>
                <div>
                  <span>Văn phòng</span>
                  <strong>{aiReview.useCaseFit.office}</strong>
                </div>
                <div>
                  <span>AI / Local LLM</span>
                  <strong>{aiReview.useCaseFit.ai}</strong>
                </div>
              </div>
            )}

            {aiReview.optimizationSuggestions?.length > 0 && (
              <div className="uc8-opt-list">
                <h3>Đề xuất tối ưu linh kiện</h3>
                <ul>
                  {aiReview.optimizationSuggestions.map((item, idx) => (
                    <li key={idx}>
                      <div>
                        <span className="uc8-slot-tag">{item.slot}</span>
                        <strong>{item.suggestedChange}</strong>
                        <p>{item.reason}</p>
                      </div>
                      {item.estimatedDeltaVnd !== 0 && (
                        <span className="uc8-delta">
                          {item.estimatedDeltaVnd > 0 ? "+" : ""}
                          {formatPrice(item.estimatedDeltaVnd)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
