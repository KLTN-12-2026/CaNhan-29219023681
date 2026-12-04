import React from "react";

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Đã xảy ra lỗi hiển thị ngoài ý muốn.",
    };
  }

  componentDidCatch(error, info) {
    console.error("[ErrorBoundary] Uncaught UI error:", error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: "" });
    window.location.assign("/");
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            background: "#f4f6f8",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}
        >
          <div
            style={{
              maxWidth: "460px",
              width: "100%",
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: "14px",
              padding: "28px",
              textAlign: "center",
              boxShadow: "0 12px 32px rgba(0,0,0,0.08)",
            }}
          >
            <div style={{ fontSize: "34px", marginBottom: "10px" }}>⚠️</div>
            <h1 style={{ margin: "0 0 8px", fontSize: "19px", color: "#1a1a1a" }}>
              Trang tạm thời gặp sự cố
            </h1>
            <p style={{ margin: "0 0 18px", fontSize: "13.5px", color: "#4b5563", lineHeight: 1.5 }}>
              {this.state.errorMessage}
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
              <button
                type="button"
                onClick={this.handleReload}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#d70018",
                  color: "#ffffff",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Tải lại trang
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "1px solid #d1d5db",
                  background: "#ffffff",
                  color: "#1a1a1a",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Về trang chủ
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
