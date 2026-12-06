import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import { useCart } from "../context/CartContext.jsx";
import {
  cancelCustomerOrder,
  changeAccountPassword,
  createUserAddress,
  deleteUserAddress,
  fetchCustomerOrders,
  fetchMyAssemblyRequests,
  fetchAccountProfile,
  fetchProduct,
  fetchUserAddresses,
  isApiConfigured,
  loginAccount,
  loginWithGoogle,
  logoutAccount,
  registerAccount,
  registerWithGoogle,
  resendRegistrationOtp,
  requestPasswordReset,
  resetPassword,
  setDefaultUserAddress,
  updateAccountProfile,
  updateUserAddress,
  verifyRegistrationOtp,
} from "../services/api.js";

const DEMO_ACCOUNTS = import.meta.env.DEV
  ? [
      { role: "customer", label: "Khách hàng", email: "customer@pcstore.vn", password: "Customer@2026" },
      { role: "staff", label: "Nhân viên", email: "staff@pcstore.vn", password: "Staff@2026" },
      { role: "manager", label: "Quản lý", email: "manager@pcstore.vn", password: "Manager@2026" },
      { role: "admin", label: "Quản trị", email: "admin@pcstore.vn", password: "Admin@2026" },
    ]
  : [];

function isCustomerReturnPath(path) {
  return /^\/(?![\/\\])/.test(path) && !/^\/(admin|manager|staff)([/?#]|$)/i.test(path);
}

function computePasswordScore(password) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

export function AccountPage({ initialMode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const roleParam = params.get("role");
  const forceErrorState = import.meta.env.DEV && params.get("state") === "error";
  const forceVerifyStep = import.meta.env.DEV && params.get("step") === "verify";
  const resolvedInitialMode =
    initialMode ||
    (location.pathname === "/register" || params.get("mode") === "register" || forceVerifyStep
      ? "register"
      : "login");

  const tabParam = params.get("tab");
  const modalParam = params.get("modal");
  const apiEnabled = isApiConfigured();
  const hasSavedToken = apiEnabled && Boolean(sessionStorage.getItem("nova-access-token"));
  const hasActiveSession = Boolean(
    sessionStorage.getItem("nova-access-token") || sessionStorage.getItem("nova-auth-user"),
  );
  const [profile, setProfile] = useState(() => {
    const saved = readStorage("nova-profile", null);
    if (hasActiveSession) {
      return (
        saved || {
          name: "Thành viên PCSTORE",
          email: sessionStorage.getItem("nova-auth-user") || "",
          phone: "",
          avatar: "",
        }
      );
    }
    if (!apiEnabled) {
      if (saved) return saved;
      if (tabParam || modalParam) {
        return { name: "Nguyễn Văn A", email: "user@example.com", phone: "0987654321" };
      }
    }
    return null;
  });
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState(resolvedInitialMode);
  const [isLoading, setIsLoading] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(() => hasSavedToken && !readStorage("nova-profile", null));
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCodeHint, setResetCodeHint] = useState("");
  const [resetError, setResetError] = useState("");
  const oauthExchange = useRef(null);
  const [selectedRole, setSelectedRole] = useState(
    ["customer", "staff", "manager", "admin"].includes(roleParam) ? roleParam : "customer",
  );

  // Login states
  const [emailValue, setEmailValue] = useState(() => localStorage.getItem("nova-remembered-email") || "");
  const [passwordValue, setPasswordValue] = useState("");
  const [emailError, setEmailError] = useState(
    forceErrorState && resolvedInitialMode === "login"
      ? "Định dạng email không hợp lệ (ví dụ: name@domain.com)"
      : "",
  );
  const [passwordInvalid, setPasswordInvalid] = useState(
    forceErrorState && resolvedInitialMode === "login",
  );
  const [authBanner, setAuthBanner] = useState(
    forceErrorState && resolvedInitialMode === "login"
      ? "Email hoặc mật khẩu không chính xác. Vui lòng thử lại!"
      : "",
  );

  // Registration states
  const [regFullName, setRegFullName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [regAgreeTerms, setRegAgreeTerms] = useState(false);
  const [regNewsletter, setRegNewsletter] = useState(false);
  const [regErrors, setRegErrors] = useState(() =>
    forceErrorState && resolvedInitialMode === "register"
      ? {
          phone: "Số điện thoại không đúng định dạng hoặc đã tồn tại",
          email: "Email này đã được đăng ký tài khoản",
          confirmPassword: "Mật khẩu xác nhận không khớp",
        }
      : {},
  );

  // Post-registration OTP verification states
  const [verifyStep, setVerifyStep] = useState(forceVerifyStep);
  const [pendingRegData, setPendingRegData] = useState(
    forceVerifyStep
      ? { fullName: "Khách hàng PCSTORE", email: "user@example.com", phone: "", password: "" }
      : null,
  );
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [otpError, setOtpError] = useState("");
  const [devOtpHint, setDevOtpHint] = useState("");
  const [resendTimer, setResendTimer] = useState(60);
  const otpRefs = useRef([]);

  useEffect(() => {
    const nextMode =
      initialMode ||
      (location.pathname === "/register" || params.get("mode") === "register" || forceVerifyStep
        ? "register"
        : "login");
    setMode(nextMode);
    if (forceVerifyStep) {
      setVerifyStep(true);
      setPendingRegData((prev) => prev || { fullName: "Khách hàng PCSTORE", email: "user@example.com", phone: "", password: "" });
    }
  }, [initialMode, location.pathname, location.search, forceVerifyStep]);

  useEffect(() => {
    if (!verifyStep) return undefined;
    setResendTimer(60);
    const interval = setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [verifyStep]);

  useEffect(() => {
    if (!apiEnabled || !sessionStorage.getItem("nova-access-token")) return;
    let active = true;
    fetchAccountProfile()
      .then((user) => {
        if (!active) return;
        const nextProfile = {
          name: user.fullName,
          email: user.email,
          phone: user.phone || "",
          avatar: user.avatarUrl || "",
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        window.dispatchEvent(new Event("nova-auth-changed"));
      })
      .catch((error) => {
        console.error("Không thể tải thông tin tài khoản.", error);
        if (!active) return;
        if (error?.status === 401) {
          sessionStorage.removeItem("nova-access-token");
          sessionStorage.removeItem("nova-auth-user");
          sessionStorage.removeItem("nova-role");
          setProfile(null);
          window.dispatchEvent(new Event("nova-auth-changed"));
        } else {
          setMessage(error.message || "Không thể tải thông tin tài khoản mới nhất từ máy chủ.");
        }
      })
      .finally(() => {
        if (active) setIsProfileLoading(false);
      });
    return () => { active = false; };
  }, [apiEnabled]);

  // Handle Google OAuth 2.0 callback (?code=... on /login)
  useEffect(() => {
    const oauthCode = params.get("code");
    const oauthError = params.get("error");
    if (oauthError) {
      setAuthBanner("Bạn đã hủy đăng nhập bằng Google hoặc tài khoản chưa được cấp quyền thử nghiệm.");
      navigate("/login", { replace: true });
      return;
    }
    if (!oauthCode) return;

    let active = true;
    setIsLoading(true);
    setAuthBanner("");
    if (oauthExchange.current?.code !== oauthCode) {
      const redirectUri = `${window.location.origin}/login`;
      const savedReturn = sessionStorage.getItem("nova-google-return") || "";
      const googleMode = sessionStorage.getItem("nova-google-mode") || "login";
      const savedState = sessionStorage.getItem("nova-google-state");
      sessionStorage.removeItem("nova-google-return");
      sessionStorage.removeItem("nova-google-mode");
      sessionStorage.removeItem("nova-google-state");
      const exchange = googleMode === "register" ? registerWithGoogle : loginWithGoogle;
      const result = !apiEnabled || !savedState || params.get("state") !== savedState
        ? Promise.reject(new Error("Phiên xác thực Google không hợp lệ. Vui lòng thử lại."))
        : exchange({ code: oauthCode, redirectUri });
      oauthExchange.current = { code: oauthCode, savedReturn, result };
    }

    const { result, savedReturn } = oauthExchange.current;
    (async () => {
      try {
        const authResult = await result;
        if (!active) return;
        sessionStorage.setItem("nova-access-token", authResult.accessToken);
        const resolvedRole = String(authResult.user?.role || "customer").toLowerCase();
        sessionStorage.setItem("nova-role", resolvedRole);
        sessionStorage.setItem("nova-auth-user", authResult.user.email);
        const nextProfile = {
          name: authResult.user.fullName,
          email: authResult.user.email,
          phone: authResult.user.phone || "",
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        window.dispatchEvent(new Event("nova-auth-changed"));
        clearAuthErrors();
        const isSafeReturn = isCustomerReturnPath(savedReturn);
        const targetRedirect =
          authResult.redirectPath ||
          (resolvedRole === "admin"
            ? "/admin/users"
            : resolvedRole === "manager"
            ? "/manager/dashboard"
            : resolvedRole === "staff"
            ? "/staff/orders"
            : "/");
        if (resolvedRole === "customer") {
          navigate(isSafeReturn ? savedReturn : targetRedirect, { replace: true });
        } else {
          navigate(targetRedirect, { replace: true });
        }
      } catch (err) {
        if (!active) return;
        console.error("Google OAuth error:", err);
        setAuthBanner(err.message || "Đăng nhập bằng Google thất bại. Vui lòng thử lại.");
        navigate("/login", { replace: true });
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => { active = false; };
  }, [location.search, apiEnabled]);

  function startGoogleLogin(authMode = "login") {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      setAuthBanner("Chưa cấu hình VITE_GOOGLE_CLIENT_ID trong FRONTEND/.env.local.");
      return;
    }
    const returnUrl = params.get("returnUrl") || "";
    sessionStorage.setItem("nova-google-return", returnUrl);
    const state = crypto.randomUUID();
    sessionStorage.setItem("nova-google-state", state);
    sessionStorage.setItem("nova-google-mode", authMode === "register" ? "register" : "login");
    const redirectUri = `${window.location.origin}/login`;
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("access_type", "offline");
    authUrl.searchParams.set("prompt", "select_account");
    window.location.assign(authUrl.toString());
  }

  function clearAuthErrors() {
    setEmailError("");
    setPasswordInvalid(false);
    setAuthBanner("");
    setRegErrors({});
    setOtpError("");
  }

  function handleEmailChange(event) {
    const val = event.target.value;
    setEmailValue(val);
    if (emailError && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) {
      setEmailError("");
    }
  }

  function handlePasswordChange(event) {
    const val = event.target.value;
    setPasswordValue(val);
    if (passwordInvalid && val.length > 0) {
      setPasswordInvalid(false);
    }
  }

  function validateRegistration() {
    const errors = {};
    const nameTrimmed = regFullName.trim();
    const phoneDigits = regPhone.trim().replace(/\s+/g, "");
    const emailTrimmed = regEmail.trim();

    if (!nameTrimmed) {
      errors.fullName = "Vui lòng nhập họ và tên";
    }
    if (!/^0\d{9}$/.test(phoneDigits)) {
      errors.phone = "Số điện thoại VN phải gồm đúng 10 chữ số (bắt đầu bằng 0)";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      errors.email = "Định dạng email không hợp lệ (ví dụ: name@domain.com)";
    }
    const strongPassword =
      regPassword.length >= 8 &&
      /[A-Z]/.test(regPassword) &&
      /\d/.test(regPassword) &&
      /[^A-Za-z0-9]/.test(regPassword);
    if (!strongPassword) {
      errors.password = "Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt";
    }
    if (!regConfirmPassword || regConfirmPassword !== regPassword) {
      errors.confirmPassword = "Mật khẩu xác nhận không khớp";
    }
    if (!regAgreeTerms) {
      errors.terms = "Vui lòng đồng ý với Điều khoản dịch vụ và Chính sách bảo mật";
    }
    return errors;
  }

  async function submitRegister(event) {
    event.preventDefault();
    const errors = validateRegistration();
    if (Object.keys(errors).length > 0) {
      setRegErrors(errors);
      return;
    }
    setRegErrors({});
    setMessage("");
    const payload = {
      fullName: regFullName.trim(),
      phone: regPhone.trim().replace(/\s+/g, ""),
      email: regEmail.trim(),
      password: regPassword,
    };

    try {
      setIsLoading(true);
      if (apiEnabled) {
        const result = await registerAccount(payload);
        setDevOtpHint(result?.devOtp || "");
      } else {
        setDevOtpHint("123456");
      }
      setPendingRegData(payload);
      setOtpDigits(["", "", "", "", "", ""]);
      setOtpError("");
      setResendTimer(60);
      setVerifyStep(true);
    } catch (error) {
      console.error("Đăng ký thất bại.", error);
      const errMsg = error?.message || "Không thể đăng ký tài khoản.";
      if (error?.data?.pendingVerification) {
        setPendingRegData({ email: payload.email });
        setDevOtpHint("");
        setOtpDigits(["", "", "", "", "", ""]);
        setOtpError(errMsg);
        setVerifyStep(true);
        return;
      }
      if (error?.status === 409 || /đã được đăng ký/i.test(errMsg)) {
        setRegErrors({ email: "Email này đã được đăng ký" });
      }
      setMessage(errMsg);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleResendOtp() {
    const email = pendingRegData?.email || regEmail.trim();
    if (!email) return;
    setOtpError("");
    try {
      setIsLoading(true);
      if (apiEnabled) {
        const result = await resendRegistrationOtp({ email });
        setDevOtpHint(result?.devOtp || "");
      }
      setResendTimer(60);
    } catch (error) {
      setOtpError(error?.message || "Không thể gửi lại mã OTP.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleOtpChange(index, value) {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    setOtpError("");
    if (digit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index, event) {
    if (event.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  }

  function handleOtpPaste(event) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    event.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    setOtpError("");
    const focusIndex = Math.min(pasted.length, 5);
    otpRefs.current[focusIndex]?.focus();
  }

  async function confirmOtpVerification(event) {
    event.preventDefault();
    const code = otpDigits.join("");
    if (code.length < 6) {
      setOtpError("Vui lòng nhập đủ 6 chữ số mã xác thực.");
      return;
    }
    const targetData = pendingRegData || {
      fullName: regFullName.trim() || "Khách hàng PCSTORE",
      email: regEmail.trim() || "user@example.com",
      phone: regPhone.trim() || "",
      password: regPassword,
    };

    try {
      setIsLoading(true);
      if (apiEnabled) {
        const authResult = await verifyRegistrationOtp({
          email: targetData.email,
          otp: code,
        });
        sessionStorage.setItem("nova-access-token", authResult.accessToken);
        const resolvedRole = String(authResult.user?.role || "customer").toLowerCase();
        sessionStorage.setItem("nova-role", resolvedRole);
        sessionStorage.setItem("nova-auth-user", authResult.user.email);
        const nextProfile = {
          name: authResult.user.fullName,
          email: authResult.user.email,
          phone: authResult.user.phone || targetData.phone || "",
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        window.dispatchEvent(new Event("nova-auth-changed"));
      } else {
        const nextProfile = {
          name: targetData.fullName || "Khách hàng PCSTORE",
          email: targetData.email || "user@example.com",
          phone: targetData.phone || "",
        };
        sessionStorage.setItem("nova-role", "customer");
        sessionStorage.setItem("nova-auth-user", nextProfile.email);
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        window.dispatchEvent(new Event("nova-auth-changed"));
      }
      setVerifyStep(false);
      setPendingRegData(null);
      setDevOtpHint("");
      setMessage("Tạo và xác thực tài khoản thành công.");
      clearAuthErrors();
      navigate("/", { replace: true });
    } catch (error) {
      console.error("Không thể hoàn tất đăng ký.", error);
      setOtpError(error.message || "Mã xác thực không hợp lệ hoặc đã hết hạn.");
    } finally {
      setIsLoading(false);
    }
  }

  async function submitAuth(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    if (!emailOk || !password) {
      setEmailError("Định dạng email không hợp lệ (ví dụ: name@domain.com)");
      setPasswordInvalid(true);
      setAuthBanner("Email hoặc mật khẩu không chính xác. Vui lòng thử lại!");
      return;
    }

    function rememberEmail() {
      if (formData.get("remember")) localStorage.setItem("nova-remembered-email", email);
      else localStorage.removeItem("nova-remembered-email");
    }

    try {
      if (apiEnabled) {
        setIsLoading(true);
        const authResult = await loginAccount({
          email,
          password,
        });
        sessionStorage.setItem("nova-access-token", authResult.accessToken);
        const resolvedRole = String(authResult.user?.role || "customer").toLowerCase();
        sessionStorage.setItem("nova-role", resolvedRole);
        sessionStorage.setItem("nova-auth-user", authResult.user.email);
        const nextProfile = {
          name: authResult.user.fullName,
          email: authResult.user.email,
          phone: authResult.user.phone || "",
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        localStorage.removeItem("nova-access-token");
        window.dispatchEvent(new Event("nova-auth-changed"));
        rememberEmail();
        setMessage("Đăng nhập thành công.");
        clearAuthErrors();
        const returnUrl = params.get("returnUrl") || "";
        const isSafeCustomerReturn = isCustomerReturnPath(returnUrl);
        const targetRedirect =
          authResult.redirectPath ||
          (resolvedRole === "admin"
            ? "/admin/users"
            : resolvedRole === "manager"
            ? "/manager/dashboard"
            : resolvedRole === "staff"
            ? "/staff/orders"
            : "/");
        if (resolvedRole === "customer") {
          navigate(isSafeCustomerReturn ? returnUrl : targetRedirect, { replace: true });
        } else {
          navigate(targetRedirect, { replace: true });
        }
        return;
      }

      const matchedDemo = DEMO_ACCOUNTS.find(
        (acc) => acc.email.toLowerCase() === email.toLowerCase() && acc.password === password,
      );
      if (!matchedDemo) {
        return;
      }

      const demoRole = matchedDemo.role;
      sessionStorage.setItem("nova-role", demoRole);
      sessionStorage.setItem("nova-auth-user", matchedDemo.email);
      const nextProfile = {
        name:
          demoRole === "admin"
            ? "Phạm Minh Quản Trị"
            : demoRole === "manager"
            ? "Hoàng Quốc Quản Lý"
            : demoRole === "staff"
            ? "Trần Thị Nhân Viên"
            : "Nguyễn Văn Khách",
        email: matchedDemo.email,
        phone: "",
      };
      writeStorage("nova-profile", nextProfile);
      setProfile(nextProfile);
      rememberEmail();
      window.dispatchEvent(new Event("nova-auth-changed"));
      setMessage("Đăng nhập thành công.");
      clearAuthErrors();
      const returnUrl = params.get("returnUrl") || "";
      const isSafeCustomerReturn = isCustomerReturnPath(returnUrl);
      if (demoRole === "admin") navigate("/admin/users", { replace: true });
      else if (demoRole === "manager") navigate("/manager/dashboard", { replace: true });
      else if (demoRole === "staff") navigate("/staff/orders", { replace: true });
      else navigate(isSafeCustomerReturn ? returnUrl : "/", { replace: true });
    } catch (error) {
      console.error("Không thể xác thực tài khoản.", error);
      setPasswordInvalid(true);
      if (!emailOk) {
        setEmailError("Định dạng email không hợp lệ (ví dụ: name@domain.com)");
      }
      setAuthBanner(error.message || "Email hoặc mật khẩu không chính xác. Vui lòng thử lại!");
      setMessage("");
    } finally {
      setIsLoading(false);
    }
  }

  function closePasswordReset() {
    setShowForgot(false);
    setResetEmail("");
    setResetError("");
    setResetCodeHint("");
    clearAuthErrors();
  }

  async function submitForgot(event) {
    event.preventDefault();
    if (isLoading) return;
    const form = new FormData(event.currentTarget);
    const email = resetEmail || String(form.get("email") || "").trim();
    setResetError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setResetError("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }
    if (!apiEnabled) {
      setResetError("Chức năng khôi phục mật khẩu cần kết nối với máy chủ.");
      return;
    }

    setIsLoading(true);
    try {
      if (!resetEmail) {
        const result = await requestPasswordReset(email);
        setResetEmail(email);
        setResetCodeHint(result.devOtp || "");
      } else {
        const otp = String(form.get("otp") || "").trim();
        const newPassword = String(form.get("newPassword") || "");
        if (!/^\d{6}$/.test(otp)) throw new Error("Vui lòng nhập đủ 6 chữ số OTP.");
        if (computePasswordScore(newPassword) < 4) {
          throw new Error("Mật khẩu cần ít nhất 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt.");
        }
        if (newPassword !== form.get("confirmPassword")) throw new Error("Mật khẩu xác nhận không khớp.");
        await resetPassword({ email, otp, newPassword });
        closePasswordReset();
        setEmailValue(email);
        setPasswordValue("");
        setMessage("Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.");
      }
    } catch (error) {
      setResetError(error.message);
    } finally {
      setIsLoading(false);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      setIsLoading(true);
      const updated = await updateAccountProfile({
        fullName: formData.get("fullName"),
        email: formData.get("email"),
        phone: formData.get("phone") || null,
      });
      const nextProfile = { name: updated.fullName, email: updated.email, phone: updated.phone || "" };
      writeStorage("nova-profile", nextProfile);
      setProfile(nextProfile);
      setMessage("Đã cập nhật thông tin tài khoản.");
    } catch (error) {
      console.error("Không thể cập nhật hồ sơ khách hàng.", error);
      setMessage(error.message || "Không thể cập nhật thông tin.");
    } finally {
      setIsLoading(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    if (formData.get("newPassword") !== formData.get("confirmPassword")) {
      setMessage("Mật khẩu mới và xác nhận mật khẩu chưa trùng khớp.");
      return;
    }
    try {
      setIsLoading(true);
      await changeAccountPassword({
        currentPassword: formData.get("currentPassword"),
        newPassword: formData.get("newPassword"),
      });
      event.currentTarget.reset();
      setMessage("Đã đổi mật khẩu thành công.");
    } catch (error) {
      console.error("Không thể đổi mật khẩu.", error);
      setMessage(error.message || "Không thể đổi mật khẩu.");
    } finally {
      setIsLoading(false);
    }
  }

  async function signOut() {
    try {
      await logoutAccount();
    } catch (error) {
      console.error("Không thể đóng phiên trên máy chủ.", error);
    }
    window.localStorage.removeItem("nova-profile");
    window.localStorage.removeItem("nova-access-token");
    sessionStorage.removeItem("nova-access-token");
    sessionStorage.removeItem("nova-role");
    sessionStorage.removeItem("nova-auth-user");
    window.dispatchEvent(new Event("nova-auth-changed"));
    setProfile(null);
    setMode("login");
    setMessage("");
    navigate("/login", { replace: true });
  }

  const hasErrorState = Boolean(authBanner || emailError || passwordInvalid);
  const passwordScore = computePasswordScore(regPassword);

  const eyeSvg = showPassword ? (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

  const googleSvg = (
    <svg className="auth-google-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z" />
    </svg>
  );

  return (
    <div className={`page-wrap account-wrap ${profile ? "container" : "auth-screen"}`}>
      {profile && <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>Tài khoản</span></div>}
      {isProfileLoading ? (
        <section className="auth-card"><p>Đang tải thông tin tài khoản...</p></section>
      ) : !profile ? (
        verifyStep ? (
          <section className="auth-card auth-verify-card">
            <Link className="auth-brand" to="/" aria-label="PCSTORE trang chủ">
              <span className="brand-mark">N</span>
              <span className="brand-name">PC<span>STORE</span><small>BUILD YOUR NEXT LEVEL</small></span>
            </Link>
            <h1>Xác thực tài khoản</h1>
            <p className="auth-verify-subtitle">
              Mã xác thực gồm 6 số đã được gửi tới email
              <strong>{pendingRegData?.email || regEmail || "user@example.com"}</strong>
            </p>
            <form className="auth-verify-form" onSubmit={confirmOtpVerification} noValidate>
              <div className="auth-otp-grid" onPaste={handleOtpPaste}>
                {otpDigits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => { otpRefs.current[index] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    placeholder="—"
                    aria-label={`Chữ số xác thực ${index + 1}`}
                    onChange={(event) => handleOtpChange(index, event.target.value)}
                    onKeyDown={(event) => handleOtpKeyDown(index, event)}
                  />
                ))}
              </div>
              {otpError && <small className="auth-field-error auth-otp-error">{otpError}</small>}
              {devOtpHint && (
                <p className="p3-hint-text" style={{ textAlign: "center", marginTop: "6px" }}>
                  Mã OTP môi trường Dev (chưa cấu hình SMTP): <strong>{devOtpHint}</strong>
                </p>
              )}
              <div className="auth-resend">
                {resendTimer > 0 ? (
                  <span>Gửi lại mã sau ({resendTimer}s)</span>
                ) : (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleResendOtp}
                  >
                    Gửi lại mã xác thực
                  </button>
                )}
              </div>
              <div className="auth-verify-actions">
                <button
                  type="button"
                  className="auth-btn-secondary"
                  onClick={() => {
                    setVerifyStep(false);
                    setOtpError("");
                  }}
                >
                  Đổi email
                </button>
                <button type="submit" className="auth-submit auth-verify-submit" disabled={isLoading}>
                  {isLoading ? "Đang xác nhận..." : "Xác nhận & Hoàn tất"}
                </button>
              </div>
            </form>
          </section>
        ) : mode === "login" && !showForgot ? (
          <section className="p2-login-wrapper">
            <div className="p2-auth-card">
              {/* Left Column (45%): Brand & Member Benefits */}
              <div className="p2-auth-brand-col">
                <div className="p2-auth-brand-top">
                  <Link to="/" className="p2-auth-logo" aria-label="PCSTORE trang chủ">
                    <span className="p2-auth-logo-mark">PCS</span>
                    <span className="p2-auth-logo-text">
                      PCSTORE<span>.VN</span>
                      <small>PC GAMING • WORKSTATION</small>
                    </span>
                  </Link>
                  <span className="p2-auth-member-pill">TÀI KHOẢN THÀNH VIÊN</span>
                  <h2>Chào mừng trở lại!</h2>
                  <p>
                    Đăng nhập hệ thống PCSTORE để quản lý cấu hình PC, đơn hàng và nhận ưu đãi thành viên mới nhất.
                  </p>
                </div>

                <ul className="p2-auth-benefits">
                  <li>
                    <span className="p2-benefit-icon">🛒</span>
                    <span>Thêm sản phẩm vào giỏ hàng &amp; đặt hàng nhanh chóng.</span>
                  </li>
                  <li>
                    <span className="p2-benefit-icon">🖥</span>
                    <span>Lưu và quản lý các cấu hình PC đã xây dựng.</span>
                  </li>
                  <li>
                    <span className="p2-benefit-icon">🛡</span>
                    <span>Theo dõi đơn hàng &amp; tra cứu bảo hành điện tử.</span>
                  </li>
                  <li>
                    <span className="p2-benefit-icon">🎁</span>
                    <span>Nhận ưu đãi và voucher độc quyền cho thành viên.</span>
                  </li>
                </ul>
              </div>

              {/* Right Column (55%): Login Form */}
              <div className="p2-auth-form-col">
                <div className="p2-form-header">
                  <h1>Đăng nhập</h1>
                  <p>Đăng nhập để tiếp tục mua sắm và xây dựng cấu hình PC</p>
                </div>

                {message && !authBanner && <p role="status">{message}</p>}
                {authBanner && (
                  <div className="p2-error-alert" role="alert">
                    <span className="p2-error-icon" aria-hidden="true">⚠</span>
                    <div>
                      <strong>Đăng nhập thất bại</strong>
                      <span>{authBanner}</span>
                    </div>
                  </div>
                )}

                <form className="p2-login-form" onSubmit={submitAuth} noValidate>
                  <div className={`p2-field ${emailError ? "is-invalid" : ""}`}>
                    <label htmlFor="login-email">
                      {hasErrorState ? "Email" : "Email / Tên đăng nhập"}
                    </label>
                    <div className="p2-input-wrap">
                      <span className="p2-input-icon" aria-hidden="true">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="2" y="4" width="20" height="16" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </svg>
                      </span>
                      <input
                        id="login-email"
                        name="email"
                        type="text"
                        inputMode="email"
                        autoComplete="username"
                        value={emailValue}
                        onChange={handleEmailChange}
                        placeholder={hasErrorState ? "Email không hợp lệ" : "Nhập email của bạn..."}
                      />
                    </div>
                    {emailError && <small className="p2-field-error">{emailError}</small>}
                  </div>

                  <div className={`p2-field ${passwordInvalid ? "is-invalid" : ""}`}>
                    <label htmlFor="login-password">Mật khẩu</label>
                    <div className="p2-input-wrap">
                      <span className="p2-input-icon" aria-hidden="true">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                      </span>
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        maxLength="128"
                        autoComplete="current-password"
                        value={passwordValue}
                        onChange={handlePasswordChange}
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        className="p2-eye-btn"
                        aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                        onClick={() => setShowPassword((value) => !value)}
                      >
                        {eyeSvg}
                      </button>
                    </div>
                  </div>

                  <div className="p2-util-row">
                    <label className="p2-remember">
                      <input name="remember" type="checkbox" defaultChecked={Boolean(localStorage.getItem("nova-remembered-email"))} />
                      <span>Ghi nhớ email</span>
                    </label>
                    <button type="button" className="p2-forgot-link" onClick={() => {
                      setShowForgot(true);
                      setMessage("");
                      clearAuthErrors();
                    }}>
                      Quên mật khẩu?
                    </button>
                  </div>

                  <button className="p2-submit-btn" type="submit" disabled={isLoading}>
                    {isLoading ? "Đang xử lý..." : "ĐĂNG NHẬP"}
                  </button>
                </form>

                {!hasErrorState && (
                  <>
                    <div className="p2-divider">
                      <span>Hoặc đăng nhập bằng</span>
                    </div>
                    <button
                      className="p2-social-btn"
                      type="button"
                      disabled={isLoading}
                      onClick={startGoogleLogin}
                    >
                      {googleSvg}
                      <span>{isLoading ? "Đang kết nối Google..." : "Đăng nhập bằng Google"}</span>
                    </button>
                  </>
                )}

                <p className="p2-auth-footer">
                  Chưa có tài khoản?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setShowForgot(false);
                      setVerifyStep(false);
                      clearAuthErrors();
                    }}
                  >
                    Đăng ký ngay
                  </button>
                </p>
              </div>
            </div>
          </section>
        ) : mode === "register" && !showForgot ? (
          <section className="p3-register-wrapper">
            <div className="p3-auth-card">
              {/* Left Column (42%): Brand & New Member Highlights */}
              <div className="p3-auth-brand-col">
                <div className="p3-auth-brand-top">
                  <Link to="/" className="p2-auth-logo" aria-label="PCSTORE trang chủ">
                    <span className="p2-auth-logo-mark">PCS</span>
                    <span className="p2-auth-logo-text">
                      PCSTORE<span>.VN</span>
                      <small>PC GAMING • WORKSTATION</small>
                    </span>
                  </Link>
                  <span className="p2-auth-member-pill">GIA NHẬP CỘNG ĐỒNG PC</span>
                  <h2>Tạo tài khoản mới</h2>
                  <p>
                    Trở thành thành viên PCSTORE để lưu cấu hình Build PC, quản lý bảo hành điện tử và săn ưu đãi sớm nhất.
                  </p>
                </div>

                <ul className="p2-auth-benefits">
                  <li>
                    <span className="p2-benefit-icon">🛒</span>
                    <span>Mua sắm linh kiện &amp; thêm vào giỏ hàng dễ dàng.</span>
                  </li>
                  <li>
                    <span className="p2-benefit-icon">🖥</span>
                    <span>Lưu trữ cấu hình Build PC theo nhu cầu cá nhân.</span>
                  </li>
                  <li>
                    <span className="p2-benefit-icon">🛡</span>
                    <span>Quản lý lịch sử đơn hàng &amp; bảo hành nhanh chóng.</span>
                  </li>
                  <li>
                    <span className="p2-benefit-icon">⚡</span>
                    <span>Cập nhật sớm các đợt Flash Sale linh kiện.</span>
                  </li>
                </ul>
              </div>

              {/* Right Column (58%): Registration Form */}
              <div className="p3-auth-form-col">
                <div className="p2-form-header">
                  <h1>Đăng ký tài khoản</h1>
                  <p>Điền thông tin bên dưới để tạo tài khoản thành viên PCSTORE miễn phí</p>
                </div>

                {(message || Object.values(regErrors).some(Boolean)) && (
                  <div className="p2-error-alert" role="alert">
                    <span className="p2-error-icon" aria-hidden="true">⚠</span>
                    <div>
                      <strong>Vui lòng kiểm tra lại thông tin</strong>
                      <span>
                        {message || "Một số trường thông tin chưa hợp lệ hoặc chưa đầy đủ."}
                      </span>
                    </div>
                  </div>
                )}

                <form className="p3-register-form" onSubmit={submitRegister} noValidate>
                  {/* Row 1: Full Name + Phone (2 columns on Desktop) */}
                  <div className="p3-grid-two">
                    <div className={`p2-field ${regErrors.fullName ? "is-invalid" : ""}`}>
                      <label htmlFor="reg-fullname">
                        Họ và tên <em className="p3-req">*</em>
                      </label>
                      <div className="p2-input-wrap">
                        <span className="p2-input-icon" aria-hidden="true">
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                            <circle cx="12" cy="7" r="4" />
                          </svg>
                        </span>
                        <input
                          id="reg-fullname"
                          name="fullName"
                          type="text"
                          maxLength="150"
                          autoComplete="name"
                          placeholder="Nguyễn Văn A"
                          value={regFullName}
                          onChange={(event) => {
                            setRegFullName(event.target.value);
                            if (regErrors.fullName) setRegErrors((prev) => ({ ...prev, fullName: "" }));
                          }}
                        />
                      </div>
                      {regErrors.fullName && <small className="p2-field-error">{regErrors.fullName}</small>}
                    </div>

                    <div className={`p2-field ${regErrors.phone ? "is-invalid" : ""}`}>
                      <label htmlFor="reg-phone">
                        Số điện thoại <em className="p3-req">*</em>
                      </label>
                      <div className="p2-input-wrap">
                        <span className="p2-input-icon" aria-hidden="true">
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                          </svg>
                        </span>
                        <input
                          id="reg-phone"
                          name="phone"
                          type="tel"
                          inputMode="tel"
                          maxLength="20"
                          autoComplete="tel"
                          placeholder="09x xxx xxxx"
                          value={regPhone}
                          onChange={(event) => {
                            setRegPhone(event.target.value);
                            if (regErrors.phone) setRegErrors((prev) => ({ ...prev, phone: "" }));
                          }}
                        />
                      </div>
                      {regErrors.phone && <small className="p2-field-error">{regErrors.phone}</small>}
                    </div>
                  </div>

                  {/* Row 2: Email (Full Width) */}
                  <div className={`p2-field ${regErrors.email ? "is-invalid" : ""}`}>
                    <label htmlFor="reg-email">
                      Địa chỉ Email <em className="p3-req">*</em>
                    </label>
                    <div className="p2-input-wrap">
                      <span className="p2-input-icon" aria-hidden="true">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="2" y="4" width="20" height="16" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </svg>
                      </span>
                      <input
                        id="reg-email"
                        name="email"
                        type="text"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="example@gmail.com"
                        value={regEmail}
                        onChange={(event) => {
                          setRegEmail(event.target.value);
                          if (regErrors.email) setRegErrors((prev) => ({ ...prev, email: "" }));
                        }}
                      />
                    </div>
                    {regErrors.email && <small className="p2-field-error">{regErrors.email}</small>}
                  </div>

                  {/* Row 3: Password + Confirm Password (2 columns on Desktop, independent eye toggles) */}
                  <div className="p3-grid-two">
                    <div className={`p2-field ${regErrors.password ? "is-invalid" : ""}`}>
                      <label htmlFor="reg-password">
                        Mật khẩu <em className="p3-req">*</em>
                      </label>
                      <div className="p2-input-wrap">
                        <span className="p2-input-icon" aria-hidden="true">
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                        <input
                          id="reg-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          maxLength="128"
                          autoComplete="new-password"
                          placeholder="Tối thiểu 8 ký tự"
                          value={regPassword}
                          onChange={(event) => {
                            setRegPassword(event.target.value);
                            if (regErrors.password) setRegErrors((prev) => ({ ...prev, password: "" }));
                          }}
                        />
                        <button
                          type="button"
                          className="p2-eye-btn"
                          aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                          onClick={() => setShowPassword((value) => !value)}
                        >
                          {eyeSvg}
                        </button>
                      </div>
                      <div className={`auth-strength score-${passwordScore}`} aria-hidden="true">
                        <span className={passwordScore >= 1 ? "is-active" : ""} />
                        <span className={passwordScore >= 2 ? "is-active" : ""} />
                        <span className={passwordScore >= 3 ? "is-active" : ""} />
                        <span className={passwordScore >= 4 ? "is-active" : ""} />
                      </div>
                      {regErrors.password ? (
                        <small className="p2-field-error">{regErrors.password}</small>
                      ) : (
                        <small className="p3-hint-text">
                          {regPassword
                            ? `Độ mạnh: ${["Rất yếu", "Yếu", "Trung bình", "Khá", "Mạnh"][passwordScore]} • `
                            : ""}
                          Tối thiểu 8 ký tự, gồm chữ hoa, số &amp; ký tự đặc biệt
                        </small>
                      )}
                    </div>

                    <div className={`p2-field ${regErrors.confirmPassword ? "is-invalid" : ""}`}>
                      <label htmlFor="reg-confirm-password">
                        Xác nhận mật khẩu <em className="p3-req">*</em>
                      </label>
                      <div className="p2-input-wrap">
                        <span className="p2-input-icon" aria-hidden="true">
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                        <input
                          id="reg-confirm-password"
                          name="confirmPassword"
                          type={showConfirmPassword ? "text" : "password"}
                          maxLength="128"
                          autoComplete="new-password"
                          placeholder="Nhập lại mật khẩu"
                          value={regConfirmPassword}
                          onChange={(event) => {
                            setRegConfirmPassword(event.target.value);
                            if (regErrors.confirmPassword) setRegErrors((prev) => ({ ...prev, confirmPassword: "" }));
                          }}
                        />
                        <button
                          type="button"
                          className="p2-eye-btn"
                          aria-label={showConfirmPassword ? "Ẩn xác nhận mật khẩu" : "Hiện xác nhận mật khẩu"}
                          onClick={() => setShowConfirmPassword((value) => !value)}
                        >
                          {showConfirmPassword ? (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
                              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
                              <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                      {regErrors.confirmPassword && <small className="p2-field-error">{regErrors.confirmPassword}</small>}
                    </div>
                  </div>

                  {/* Terms & Newsletter */}
                  <div className="p3-consents">
                    <label className="p3-checkbox-row">
                      <input
                        type="checkbox"
                        checked={regAgreeTerms}
                        onChange={(event) => {
                          setRegAgreeTerms(event.target.checked);
                          if (regErrors.terms) setRegErrors((prev) => ({ ...prev, terms: "" }));
                        }}
                      />
                      <span>
                        Tôi đồng ý với <Link to="/terms" target="_blank" rel="noreferrer">Điều khoản dịch vụ</Link> và <Link to="/privacy" target="_blank" rel="noreferrer">Chính sách bảo mật</Link>
                      </span>
                    </label>
                    {regErrors.terms && <small className="p2-field-error">{regErrors.terms}</small>}

                    <label className="p3-checkbox-row is-muted">
                      <input
                        type="checkbox"
                        checked={regNewsletter}
                        onChange={(event) => setRegNewsletter(event.target.checked)}
                      />
                      <span>Nhận thông báo khuyến mãi, Flash Sale linh kiện qua email</span>
                    </label>
                  </div>

                  <button className="p2-submit-btn" type="submit" disabled={isLoading}>
                    {isLoading ? "Đang xử lý..." : "ĐĂNG KÝ TÀI KHOẢN"}
                  </button>
                </form>

                <div className="p2-divider">
                  <span>Hoặc đăng ký nhanh bằng</span>
                </div>
                <button
                  className="p2-social-btn"
                  type="button"
                  disabled={isLoading}
                  onClick={() => startGoogleLogin("register")}
                >
                  {googleSvg}
                  <span>Đăng ký nhanh bằng Google</span>
                </button>

                <p className="p2-auth-footer">
                  Đã có tài khoản?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setShowForgot(false);
                      setVerifyStep(false);
                      clearAuthErrors();
                    }}
                  >
                    Đăng nhập ngay
                  </button>
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section className="auth-card">
            <div className="auth-brand-wireframe-box">
              <small className="auth-wireframe-tag">PCSTORE</small>
              <strong className="auth-wireframe-brand">PCSTORE</strong>
            </div>
            <h1>Khôi phục mật khẩu</h1>
            <p className="auth-subtitle">
              {resetEmail ? `Nếu tài khoản đang hoạt động, mã OTP sẽ được gửi tới ${resetEmail}.` : "Nhập email đã đăng ký để nhận mã đặt lại mật khẩu."}
            </p>

            <form key={resetEmail || "request"} className="auth-form" onSubmit={submitForgot}>
              {resetEmail ? (
                <>
                  <label><span>Mã OTP</span><input name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></label>
                  <label><span>Mật khẩu mới</span><input name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
                  <label><span>Xác nhận mật khẩu</span><input name="confirmPassword" type="password" autoComplete="new-password" maxLength={128} required /></label>
                  {resetCodeHint && <p role="status">Mã OTP thử nghiệm: <strong>{resetCodeHint}</strong></p>}
                </>
              ) : (
                <label><span>Email</span><input name="email" type="email" autoComplete="email" defaultValue={emailValue} required /></label>
              )}
              {resetError && <p className="auth-field-error" role="alert">{resetError}</p>}
              <button className="auth-submit" type="submit" disabled={isLoading}>
                {isLoading ? "ĐANG XỬ LÝ..." : resetEmail ? "ĐẶT LẠI MẬT KHẨU" : "GỬI MÃ XÁC THỰC"}
              </button>
              {resetEmail && <button className="auth-text-button" disabled={isLoading} type="button" onClick={() => {
                setEmailValue(resetEmail);
                setResetEmail("");
                setResetError("");
                setResetCodeHint("");
              }}>Yêu cầu mã mới</button>}
              <button className="auth-text-button" disabled={isLoading} type="button" onClick={closePasswordReset}>Quay lại đăng nhập</button>
            </form>

            <p className="auth-switch">
              Chưa có tài khoản?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setShowForgot(false);
                  setVerifyStep(false);
                  clearAuthErrors();
                }}
              >
                Đăng ký ngay
              </button>
            </p>
          </section>
        )
      ) : (
        <AccountManagerDashboard
          profile={profile}
          setProfile={setProfile}
          apiEnabled={apiEnabled}
          isLoading={isLoading}
          setIsLoading={setIsLoading}
          signOut={signOut}
        />
      )}
    </div>
  );
}

const LOCATION_DATA = {
  "TP. Hà Nội": {
    "Quận Cầu Giấy": ["Phường Dịch Vọng", "Phường Dịch Vọng Hậu", "Phường Mai Dịch", "Phường Nghĩa Tân"],
    "Quận Đống Đa": ["Phường Láng Hạ", "Phường Trung Liệt", "Phường Ô Chợ Dừa", "Phường Quang Trung"],
    "Quận Ba Đình": ["Phường Điện Biên", "Phường Đội Cấn", "Phường Kim Mã", "Phường Ngọc Hà"],
    "Quận Hoàn Kiếm": ["Phường Hàng Bạc", "Phường Hàng Bài", "Phường Hàng Trống", "Phường Tràng Tiền"],
  },
  "TP. Hồ Chí Minh": {
    "Quận 1": ["Phường Bến Nghé", "Phường Bến Thành", "Phường Đa Kao", "Phường Tân Định"],
    "Quận 3": ["Phường Võ Thị Sáu", "Phường 9", "Phường 10", "Phường 11"],
    "Quận 7": ["Phường Tân Phong", "Phường Tân Phú", "Phường Phú Mỹ", "Phường Tân Hưng"],
    "TP. Thủ Đức": ["Phường Linh Trung", "Phường Thảo Điền", "Phường An Phú", "Phường Hiệp Phú"],
  },
  "TP. Đà Nẵng": {
    "Quận Hải Châu": ["Phường Hải Châu I", "Phường Thạch Thang", "Phường Thanh Bình", "Phường Hòa Thuận Đông"],
    "Quận Sơn Trà": ["Phường An Hải Bắc", "Phường An Hải Tây", "Phường Phước Mỹ", "Phường Mân Thái"],
    "Quận Ngũ Hành Sơn": ["Phường Mỹ An", "Phường Khuê Mỹ", "Phường Hòa Hải", "Phường Hòa Quý"],
  },
};

const DEFAULT_ADDRESSES = [
  {
    id: "addr-1",
    recipientName: "Nguyễn Văn A",
    phone: "0987654321",
    province: "TP. Hà Nội",
    district: "Quận Cầu Giấy",
    ward: "Phường Dịch Vọng",
    street: "Số 123 đường ABC",
    isDefault: true,
  },
  {
    id: "addr-2",
    recipientName: "Trần Minh Hoàng",
    phone: "0912345678",
    province: "TP. Hồ Chí Minh",
    district: "Quận 1",
    ward: "Phường Bến Nghé",
    street: "Số 45 đường Nguyễn Huệ",
    isDefault: false,
  },
];

function AccountManagerDashboard({
  profile,
  setProfile,
  apiEnabled,
  isLoading,
  setIsLoading,
  signOut,
}) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const initialTab = ["profile", "password", "addresses"].includes(params.get("tab"))
    ? params.get("tab")
    : "profile";
  const forceError = params.get("state") === "error";

  const [activeTab, setActiveTab] = useState(initialTab);

  // Profile state
  const [fullName, setFullName] = useState(profile.name || "Nguyễn Văn A");
  const [phone, setPhone] = useState(profile.phone || "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar || "");
  const [profileError, setProfileError] = useState(
    forceError && initialTab === "profile" ? "File ảnh vượt quá 5MB / SĐT sai định dạng" : "",
  );
  const [profileSuccess, setProfileSuccess] = useState("");
  const fileInputRef = useRef(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwMismatchError, setPwMismatchError] = useState(
    forceError && initialTab === "password" ? "Mật khẩu nhập lại không khớp với mật khẩu mới" : "",
  );
  const [pwFeedback, setPwFeedback] = useState(
    forceError && initialTab === "password"
      ? { type: "error", text: "Mật khẩu hiện tại không chính xác! (Mã lỗi 400)" }
      : null,
  );

  // Addresses state
  const [addresses, setAddresses] = useState(() =>
    apiEnabled ? [] : readStorage("nova-addresses", DEFAULT_ADDRESSES),
  );
  const [addressModalOpen, setAddressModalOpen] = useState(params.get("modal") === "add");
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [addrForm, setAddrForm] = useState({
    recipientName: "",
    phone: "",
    province: "",
    district: "",
    ward: "",
    street: "",
    isDefault: false,
  });
  const [addrError, setAddrError] = useState("");

  useEffect(() => {
    const nextTab = params.get("tab");
    if (["profile", "password", "addresses"].includes(nextTab)) {
      setActiveTab(nextTab);
    }
    if (params.get("modal") === "add") {
      setActiveTab("addresses");
      setAddressModalOpen(true);
    }
  }, [location.search]);

  useEffect(() => {
    setFullName(profile.name || "Nguyễn Văn A");
    setPhone(profile.phone || "");
    setAvatarUrl(profile.avatar || "");
  }, [profile]);

  useEffect(() => {
    if (!apiEnabled || !sessionStorage.getItem("nova-access-token")) return;
    let active = true;
    fetchUserAddresses()
      .then((items) => {
        if (!active || !Array.isArray(items)) return;
        const mapped = items.map((item) => {
          const parts = String(item.addressDetail || "").split(",").map((p) => p.trim()).filter(Boolean);
          const ward = parts.length > 1 ? parts[parts.length - 1] : "";
          const street = parts.length > 1 ? parts.slice(0, -1).join(", ") : (item.addressDetail || "");
          return {
            id: item.id,
            recipientName: item.recipientName,
            phone: item.phone,
            province: item.province,
            district: item.district,
            ward,
            street,
            addressDetail: item.addressDetail,
            isDefault: Boolean(item.isDefault),
          };
        });
        setAddresses(mapped);

      })
      .catch((err) => {
        if (active) setAddrError(err.message || "Không thể tải sổ địa chỉ.");
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  function handleAvatarSelect(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const validTypes = ["image/jpeg", "image/png", "image/jpg", "image/webp"];
    if (!validTypes.includes(file.type)) {
      setProfileError("Định dạng ảnh không hợp lệ. Chỉ chấp nhận .PNG, .JPG, .JPEG, .WEBP");
      setProfileSuccess("");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileError("Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.");
      setProfileSuccess("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setAvatarUrl(dataUrl);
      setProfileError("");
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProfile(event) {
    event.preventDefault();
    const cleanName = fullName.trim();
    const cleanPhone = phone.trim().replace(/\s+/g, "");

    if (!cleanName) {
      setProfileError("Vui lòng nhập họ và tên của bạn.");
      setProfileSuccess("");
      return;
    }
    if (cleanPhone && !/^0\d{9}$/.test(cleanPhone)) {
      setProfileError("Số điện thoại VN phải gồm đúng 10 chữ số (bắt đầu bằng 0).");
      setProfileSuccess("");
      return;
    }

    setProfileError("");
    try {
      setIsLoading(true);
      if (apiEnabled) {
        const updated = await updateAccountProfile({
          fullName: cleanName,
          phone: cleanPhone || null,
          avatarUrl: avatarUrl || null,
        });
        const nextProfile = {
          name: updated.fullName,
          email: updated.email,
          phone: updated.phone || "",
          avatar: updated.avatarUrl ?? avatarUrl,
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        window.dispatchEvent(new Event("nova-auth-changed"));
      } else {
        const nextProfile = {
          ...profile,
          name: cleanName,
          phone: cleanPhone,
          avatar: avatarUrl,
        };
        writeStorage("nova-profile", nextProfile);
        setProfile(nextProfile);
        window.dispatchEvent(new Event("nova-auth-changed"));
      }
      setProfileSuccess("Đã lưu thay đổi hồ sơ cá nhân thành công.");
    } catch (error) {
      console.error("Không thể cập nhật hồ sơ khách hàng.", error);
      setProfileError(error.message || "Không thể cập nhật thông tin hồ sơ.");
      setProfileSuccess("");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleUpdatePassword(event) {
    event.preventDefault();
    setPwFeedback(null);

    if (!currentPassword) {
      setPwFeedback({ type: "error", text: "Mật khẩu hiện tại không đúng" });
      return;
    }
    const strongNewPw =
      newPassword.length >= 8 &&
      /[A-Z]/.test(newPassword) &&
      /\d/.test(newPassword) &&
      /[^A-Za-z0-9]/.test(newPassword);
    if (!strongNewPw) {
      setPwFeedback({
        type: "error",
        text: "Mật khẩu mới cần tối thiểu 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt.",
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwMismatchError("Mật khẩu nhập lại không khớp với mật khẩu mới");
      return;
    }
    setPwMismatchError("");

    try {
      setIsLoading(true);
      if (apiEnabled) {
        await changeAccountPassword({
          currentPassword,
          newPassword,
        });
      } else if (currentPassword === "wrong" || currentPassword === "000000") {
        throw new Error("Mật khẩu hiện tại không đúng");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPwFeedback({
        type: "success",
        text: "Cập nhật mật khẩu thành công!",
      });
    } catch (error) {
      console.error("Không thể đổi mật khẩu.", error);
      setPwFeedback({
        type: "error",
        text: error.message || "Mật khẩu hiện tại không đúng",
      });
    } finally {
      setIsLoading(false);
    }
  }

  function openNewAddressModal() {
    setEditingAddressId(null);
    setAddrForm({
      recipientName: "",
      phone: "",
      province: "",
      district: "",
      ward: "",
      street: "",
      isDefault: addresses.length === 0,
    });
    setAddrError("");
    setAddressModalOpen(true);
  }

  function openEditAddressModal(addr) {
    setEditingAddressId(addr.id);
    setAddrForm({
      recipientName: addr.recipientName,
      phone: addr.phone,
      province: addr.province,
      district: addr.district,
      ward: addr.ward || "",
      street: addr.street || addr.addressDetail || "",
      isDefault: Boolean(addr.isDefault),
    });
    setAddrError("");
    setAddressModalOpen(true);
  }

  async function handleSetDefaultAddress(id) {
    try {
      if (apiEnabled) {
        await setDefaultUserAddress(id);
      }
      const next = addresses.map((item) => ({
        ...item,
        isDefault: item.id === id,
      }));
      next.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      setAddresses(next);
      if (!apiEnabled) writeStorage("nova-addresses", next);
    } catch (error) {
      console.error("Không thể thiết lập địa chỉ mặc định.", error);
      setAddrError(error.message || "Không thể thiết lập địa chỉ mặc định.");
    }
  }

  async function handleDeleteAddress(id) {
    try {
      if (apiEnabled) {
        await deleteUserAddress(id);
      }
      const remaining = addresses.filter((item) => item.id !== id);
      if (remaining.length > 0 && !remaining.some((item) => item.isDefault)) {
        remaining[0] = { ...remaining[0], isDefault: true };
      }
      setAddresses(remaining);
      if (!apiEnabled) writeStorage("nova-addresses", remaining);
    } catch (error) {
      console.error("Không thể xóa địa chỉ.", error);
      setAddrError(error.message || "Không thể xóa địa chỉ.");
    }
  }

  async function handleSaveAddress(event) {
    event.preventDefault();
    const recipientName = addrForm.recipientName.trim();
    const cleanPhone = addrForm.phone.trim().replace(/\s+/g, "");
    const street = addrForm.street.trim();
    const ward = addrForm.ward.trim();

    if (!recipientName || !cleanPhone || !addrForm.province.trim() || !street) {
      setAddrError("Vui lòng điền đầy đủ thông tin người nhận và địa chỉ giao hàng.");
      return;
    }
    if (!/^0\d{9}$/.test(cleanPhone)) {
      setAddrError("Số điện thoại nhận hàng phải gồm đúng 10 chữ số (ví dụ: 0987654321).");
      return;
    }

    const addressDetail = ward ? `${street}, ${ward}` : street;
    const payload = {
      recipientName,
      phone: cleanPhone,
      province: addrForm.province,
      district: addrForm.district,
      addressDetail,
      isDefault: Boolean(addrForm.isDefault || addresses.length === 0),
    };

    try {
      setIsLoading(true);
      let next;
      if (apiEnabled) {
        if (editingAddressId) {
          const updated = await updateUserAddress(editingAddressId, payload);
          next = addresses.map((item) => {
            if (item.id === editingAddressId) {
              return {
                id: updated.id,
                recipientName: updated.recipientName,
                phone: updated.phone,
                province: updated.province,
                district: updated.district,
                ward,
                street,
                addressDetail: updated.addressDetail,
                isDefault: Boolean(updated.isDefault),
              };
            }
            return updated.isDefault ? { ...item, isDefault: false } : item;
          });
        } else {
          const created = await createUserAddress(payload);
          const mapped = {
            id: created.id,
            recipientName: created.recipientName,
            phone: created.phone,
            province: created.province,
            district: created.district,
            ward,
            street,
            addressDetail: created.addressDetail,
            isDefault: Boolean(created.isDefault),
          };
          next = mapped.isDefault
            ? [mapped, ...addresses.map((item) => ({ ...item, isDefault: false }))]
            : [...addresses, mapped];
        }
      } else if (editingAddressId) {
        next = addresses.map((item) => {
          if (item.id === editingAddressId) {
            return { ...item, recipientName, phone: cleanPhone, province: addrForm.province, district: addrForm.district, ward, street, addressDetail, isDefault: payload.isDefault ? true : item.isDefault };
          }
          return payload.isDefault ? { ...item, isDefault: false } : item;
        });
      } else {
        const created = { id: `addr-${Date.now()}`, recipientName, phone: cleanPhone, province: addrForm.province, district: addrForm.district, ward, street, addressDetail, isDefault: payload.isDefault };
        next = created.isDefault
          ? [created, ...addresses.map((item) => ({ ...item, isDefault: false }))]
          : [...addresses, created];
      }

      next.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
      setAddresses(next);
      if (!apiEnabled) writeStorage("nova-addresses", next);
      setAddressModalOpen(false);
    } catch (error) {
      console.error("Không thể lưu địa chỉ nhận hàng.", error);
      setAddrError(error.message || "Không thể lưu địa chỉ nhận hàng.");
    } finally {
      setIsLoading(false);
    }
  }

  const newPwScore = computePasswordScore(newPassword);
  const breadcrumbLabel =
    activeTab === "password"
      ? "Đổi mật khẩu"
      : activeTab === "addresses"
        ? "Sổ địa chỉ nhận hàng"
        : "Thông tin cá nhân";

  const provinces = Object.keys(LOCATION_DATA);
  const districts = addrForm.province && LOCATION_DATA[addrForm.province]
    ? Object.keys(LOCATION_DATA[addrForm.province])
    : [];
  const wards =
    addrForm.province &&
    addrForm.district &&
    LOCATION_DATA[addrForm.province]?.[addrForm.district]
      ? LOCATION_DATA[addrForm.province][addrForm.district]
      : [];

  function renderEyeIcon(visible) {
    return visible ? (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    ) : (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }

  return (
    <div className="acct-page">
      <nav className="acct-breadcrumbs" aria-label="Breadcrumb">
        <Link to="/">Trang chủ</Link>
        <span>&gt;</span>
        <button type="button" onClick={() => setActiveTab("profile")}>Tài khoản của tôi</button>
        <span>&gt;</span>
        <strong>{breadcrumbLabel}</strong>
      </nav>

      <h1 className="acct-main-title">Quản lý Thông tin Cá nhân</h1>

      <div className="acct-layout">
        <aside className="acct-sidebar">
          <div className="acct-user-box">
            <div className="acct-user-avatar">
              {avatarUrl ? (
                <img src={avatarUrl} alt={profile.name} />
              ) : (
                <span>{(profile.name || "N").trim().charAt(0).toUpperCase()}</span>
              )}
            </div>
            <div className="acct-user-meta">
              <small>Thành viên PCSTORE</small>
              <strong>{profile.name || "Nguyễn Văn A"}</strong>
            </div>
          </div>

          <div className="acct-nav">
            <button
              type="button"
              className={activeTab === "profile" ? "is-active" : ""}
              onClick={() => setActiveTab("profile")}
            >
              <span>Hồ sơ cá nhân</span>
              <i>›</i>
            </button>
            <button
              type="button"
              className={activeTab === "password" ? "is-active" : ""}
              onClick={() => setActiveTab("password")}
            >
              <span>Đổi mật khẩu</span>
              <i>›</i>
            </button>
            <button
              type="button"
              className={activeTab === "addresses" ? "is-active" : ""}
              onClick={() => setActiveTab("addresses")}
            >
              <span>Sổ địa chỉ nhận hàng</span>
              <i>›</i>
            </button>
            <Link to="/orders">
              <span>Lịch sử đơn hàng</span>
              <i>›</i>
            </Link>
            <button type="button" className="acct-logout-btn" onClick={signOut}>
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        <section className="acct-content-card">
          {activeTab === "profile" && (
            <div className="acct-panel">
              <header className="acct-panel-header">
                <h2>Hồ sơ của tôi</h2>
                <p>Quản lý thông tin hồ sơ để bảo mật tài khoản</p>
              </header>

              <div className="acct-profile-body">
                <form className="acct-profile-form" onSubmit={handleSaveProfile} noValidate>
                  <label className="acct-field">
                    <span className="acct-field-head">
                      <strong>Tên đăng nhập / Email</strong>
                      <small>Chỉ đọc</small>
                    </span>
                    <input
                      type="email"
                      value={profile.email || "user@example.com"}
                      readOnly
                      disabled
                      className="is-readonly"
                    />
                  </label>

                  <label className="acct-field">
                    <strong>Họ và tên</strong>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Nguyễn Văn A"
                      maxLength={150}
                    />
                  </label>

                  <label className="acct-field">
                    <strong>Số điện thoại</strong>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(event) => {
                        setPhone(event.target.value);
                        if (profileError) setProfileError("");
                      }}
                      placeholder="09x xxx xxxx"
                      maxLength={15}
                    />
                    <small className="acct-field-hint">Định dạng 10 chữ số</small>
                  </label>

                  {profileSuccess && (
                    <div className="acct-feedback is-success" role="status">
                      <small>THÀNH CÔNG</small>
                      <strong>{profileSuccess}</strong>
                    </div>
                  )}

                  <button type="submit" className="acct-dark-btn" disabled={isLoading}>
                    {isLoading ? "Đang lưu..." : "Lưu thay đổi"}
                  </button>
                </form>

                <div className="acct-avatar-column">
                  <div className="acct-avatar-preview">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Ảnh đại diện" />
                    ) : (
                      <div className="acct-avatar-placeholder">
                        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                        <small>120 × 120px</small>
                      </div>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="acct-file-hidden"
                    onChange={handleAvatarSelect}
                  />
                  <button
                    type="button"
                    className="acct-outline-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Chọn ảnh đại diện
                  </button>

                  <p className="acct-avatar-rules">
                    Dung lượng file tối đa 5MB.
                    <br />
                    Định dạng: .PNG, .JPG, .JPEG, .WEBP
                  </p>

                  {profileError && (
                    <div className="acct-avatar-error" role="alert">
                      <small>Trạng thái lỗi</small>
                      <strong>{profileError}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "password" && (
            <div className="acct-panel">
              <header className="acct-panel-header">
                <h2>Đổi mật khẩu</h2>
                <p>Để bảo mật tài khoản, vui lòng không chia sẻ mật khẩu cho người khác</p>
              </header>

              <form className="acct-password-form" onSubmit={handleUpdatePassword} noValidate>
                <label className="acct-field">
                  <strong>Mật khẩu hiện tại *</strong>
                  <span className="auth-password">
                    <input
                      type={showCurrentPw ? "text" : "password"}
                      value={currentPassword}
                      onChange={(event) => {
                        setCurrentPassword(event.target.value);
                        if (pwFeedback) setPwFeedback(null);
                      }}
                      placeholder="••••••••"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="auth-eye"
                      aria-label={showCurrentPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      onClick={() => setShowCurrentPw((v) => !v)}
                    >
                      {renderEyeIcon(showCurrentPw)}
                    </button>
                  </span>
                </label>

                <div className="acct-pw-strength-wrap">
                  <label className="acct-field">
                    <strong>Mật khẩu mới *</strong>
                    <span className="auth-password">
                      <input
                        type={showNewPw ? "text" : "password"}
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          if (pwMismatchError && confirmNewPassword === event.target.value) {
                            setPwMismatchError("");
                          }
                        }}
                        placeholder="••••••••"
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="auth-eye"
                        aria-label={showNewPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                        onClick={() => setShowNewPw((v) => !v)}
                      >
                        {renderEyeIcon(showNewPw)}
                      </button>
                    </span>
                  </label>
                  <div className="acct-strength-label-tag">Độ mạnh mật khẩu</div>
                  <div className={`auth-strength score-${newPwScore}`} aria-hidden="true">
                    <span className={newPwScore >= 1 ? "is-active" : ""} />
                    <span className={newPwScore >= 2 ? "is-active" : ""} />
                    <span className={newPwScore >= 3 ? "is-active" : ""} />
                    <span className={newPwScore >= 4 ? "is-active" : ""} />
                  </div>
                  <small className="acct-field-hint">
                    Tối thiểu 8 ký tự, bao gồm chữ số và ký tự đặc biệt
                  </small>
                </div>

                <label className={`acct-field ${pwMismatchError ? "is-invalid" : ""}`}>
                  <strong>Nhập lại mật khẩu mới *</strong>
                  <span className="auth-password">
                    <input
                      type={showConfirmPw ? "text" : "password"}
                      value={confirmNewPassword}
                      onChange={(event) => {
                        setConfirmNewPassword(event.target.value);
                        if (pwMismatchError) setPwMismatchError("");
                      }}
                      placeholder="••••••••"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="auth-eye"
                      aria-label={showConfirmPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      onClick={() => setShowConfirmPw((v) => !v)}
                    >
                      {renderEyeIcon(showConfirmPw)}
                    </button>
                  </span>
                  {pwMismatchError && (
                    <div className="acct-validation-box">
                      <small className="acct-validation-tag">Thông báo xác thực</small>
                      <p className="acct-validation-msg">{pwMismatchError}</p>
                    </div>
                  )}
                </label>

                <div className="acct-feedback-guide-wrap">
                  <small className="acct-feedback-guide-note">
                    Trạng thái cập nhật mật khẩu
                  </small>
                  {pwFeedback?.type === "error" ? (
                    <div className="acct-feedback-dashed-card is-error" role="alert">
                      <small>Lỗi</small>
                      <strong>{pwFeedback.text}</strong>
                    </div>
                  ) : pwFeedback?.type === "success" ? (
                    <div className="acct-feedback-dashed-card is-success" role="status">
                      <small>Thành công</small>
                      <strong>{pwFeedback.text}</strong>
                    </div>
                  ) : (
                    <div className="acct-feedback-dashed-card is-placeholder">
                      <small>Thông báo</small>
                      <strong>Mật khẩu hiện tại không chính xác! (Mã lỗi 400)</strong>
                    </div>
                  )}
                </div>

                <button type="submit" className="acct-dark-btn" disabled={isLoading}>
                  {isLoading ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                </button>
              </form>
            </div>
          )}

          {activeTab === "addresses" && (
            <div className="acct-panel">
              <header className="acct-panel-header acct-address-header">
                <h2>Địa chỉ của tôi</h2>
                <button type="button" className="acct-dark-btn" onClick={openNewAddressModal}>
                  + Thêm địa chỉ mới
                </button>
              </header>

              <div className="acct-address-list">
                {addresses.map((addr) => (
                  <article className="acct-address-card" key={addr.id}>
                    <div className="acct-address-top">
                      <div className="acct-address-person">
                        <strong>{addr.recipientName}</strong>
                        <span className="acct-divider">|</span>
                        <span>{addr.phone}</span>
                      </div>
                      <div className="acct-address-actions">
                        {addr.isDefault ? (
                          <span className="acct-link-text is-muted">Thiết lập mặc định</span>
                        ) : (
                          <button
                            type="button"
                            className="acct-link-underline"
                            onClick={() => handleSetDefaultAddress(addr.id)}
                          >
                            Thiết lập mặc định
                          </button>
                        )}
                        <span className="acct-divider">|</span>
                        <button
                          type="button"
                          className="acct-link-underline"
                          onClick={() => openEditAddressModal(addr)}
                        >
                          Sửa
                        </button>
                        <span className="acct-divider">|</span>
                        <button
                          type="button"
                          className="acct-link-underline"
                          onClick={() => handleDeleteAddress(addr.id)}
                        >
                          Xóa
                        </button>
                      </div>
                    </div>

                    <p className="acct-address-line">
                      {[addr.street, addr.ward, addr.district, addr.province].filter(Boolean).join(", ")}
                    </p>

                    {addr.isDefault && <span className="acct-default-badge-wireframe">Mặc định</span>}
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {addressModalOpen && (
        <div
          className="acct-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="addr-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setAddressModalOpen(false);
          }}
        >
          <div className="acct-modal">
            <header className="acct-modal-header">
              <div>
                <h3 id="addr-modal-title">
                  {editingAddressId ? "Cập nhật địa chỉ" : "Thêm địa chỉ mới"}
                </h3>
                <p>Thêm địa chỉ nhận hàng mới cho tài khoản PCSTORE</p>
              </div>
              <button
                type="button"
                className="acct-modal-close"
                aria-label="Đóng"
                onClick={() => setAddressModalOpen(false)}
              >
                ×
              </button>
            </header>

            <form className="acct-modal-form" onSubmit={handleSaveAddress} noValidate>
              <div className="acct-modal-grid-2">
                <label className="acct-field">
                  <strong>Họ và tên người nhận</strong>
                  <input
                    type="text"
                    placeholder="Nhập tên người nhận"
                    value={addrForm.recipientName}
                    onChange={(event) =>
                      setAddrForm((prev) => ({ ...prev, recipientName: event.target.value }))
                    }
                  />
                </label>
                <label className="acct-field">
                  <strong>Số điện thoại</strong>
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="09x xxx xxxx"
                    value={addrForm.phone}
                    onChange={(event) =>
                      setAddrForm((prev) => ({ ...prev, phone: event.target.value }))
                    }
                  />
                </label>
              </div>

              <div className="acct-modal-grid-3">
                <label className="acct-field">
                  <strong>Tỉnh / Thành phố</strong>
                  <input list="nova-provinces" required maxLength={100} value={addrForm.province}
                    onChange={(event) => setAddrForm((prev) => ({ ...prev, province: event.target.value, district: "", ward: "" }))} />
                  <datalist id="nova-provinces">
                    {provinces.map((province) => <option key={province} value={province} />)}
                  </datalist>
                </label>
                <label className="acct-field">
                  <strong>Quận / Huyện (nếu có)</strong>
                  <input list="nova-districts" maxLength={100} value={addrForm.district}
                    onChange={(event) => setAddrForm((prev) => ({ ...prev, district: event.target.value, ward: "" }))} />
                  <datalist id="nova-districts">
                    {districts.map((district) => <option key={district} value={district} />)}
                  </datalist>
                </label>
                <label className="acct-field">
                  <strong>Phường / Xã</strong>
                  <input list="nova-wards" maxLength={100} value={addrForm.ward}
                    onChange={(event) => setAddrForm((prev) => ({ ...prev, ward: event.target.value }))} />
                  <datalist id="nova-wards">
                    {wards.map((ward) => <option key={ward} value={ward} />)}
                  </datalist>
                </label>
              </div>

              <label className="acct-field">
                <strong>Địa chỉ cụ thể</strong>
                <textarea
                  rows={3}
                  placeholder="Số nhà, tên đường, tòa nhà..."
                  value={addrForm.street}
                  onChange={(event) =>
                    setAddrForm((prev) => ({ ...prev, street: event.target.value }))
                  }
                />
              </label>

              <label className="acct-modal-check">
                <input
                  type="checkbox"
                  checked={addrForm.isDefault}
                  onChange={(event) =>
                    setAddrForm((prev) => ({ ...prev, isDefault: event.target.checked }))
                  }
                />
                <span>Đặt làm địa chỉ mặc định</span>
              </label>

              {addrError && <small className="acct-validation-msg">{addrError}</small>}

              <div className="acct-modal-actions">
                <button
                  type="button"
                  className="acct-outline-btn"
                  onClick={() => setAddressModalOpen(false)}
                >
                  Trở lại
                </button>
                <button type="submit" className="acct-dark-btn acct-modal-submit">
                  Hoàn thành (Thêm địa chỉ)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function OrdersPage() {
  const [orders, setOrders] = useState(() => {
    const saved = readStorage("nova-orders", null);
    if (saved && saved.length > 0) return saved;
    // Default sample orders matching wireframes Image 4 & Image 15
    return [
      {
        id: "ORD-2026-001",
        createdAt: "2026-11-05T09:00:00Z",
        status: "Đang giao hàng",
        paymentStatus: "Đã thanh toán",
        paymentMethod: "Chuyển khoản VietQR",
        carrier: "GHN Express",
        trackingCode: "VN123456",
        total: 28045000,
        subtotal: 28500000,
        shippingFee: 45000,
        discount: 500000,
        voucherCode: "PCSTORE500",
        customer: {
          fullName: "Nguyễn Văn A",
          phone: "0987xxxxxx",
          address: "Số 123 đường ABC, Phường X, Quận Y, TP. Hà Nội",
        },
        items: [
          {
            product: {
              id: "item-1",
              name: "Intel Core i7-13700K 16 Cores / 24 Threads",
              sku: "SKU-CPU-001",
              warranty: "36 Tháng",
              price: 8500000,
              image: "https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=120&q=80",
            },
            quantity: 1,
          },
          {
            product: {
              id: "item-2",
              name: "Card màn hình ASUS Dual GeForce RTX 4070 OC 12GB",
              sku: "SKU-VGA-099",
              warranty: "36 Tháng",
              price: 10000000,
              image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=120&q=80",
            },
            quantity: 2,
          },
        ],
      },
      {
        id: "ORD-2026-002",
        createdAt: "2026-10-20T14:30:00Z",
        status: "Hoàn tất",
        paymentStatus: "Đã thanh toán",
        paymentMethod: "VietQR",
        carrier: "GHTK",
        trackingCode: "VN998877",
        total: 25000000,
        subtotal: 25000000,
        shippingFee: 0,
        discount: 0,
        customer: {
          fullName: "Nguyễn Văn A",
          phone: "0987xxxxxx",
          address: "Số 123 đường ABC, Phường X, Quận Y, TP. Hà Nội",
        },
        items: [
          {
            product: {
              id: "pc-prebuilt-01",
              name: "Gói PC Gaming Prebuilt PCSTORE Ultimate 01",
              sku: "SKU-PC-01",
              warranty: "36 Tháng",
              price: 25000000,
              image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=120&q=80",
            },
            quantity: 1,
          },
        ],
      },
      {
        id: "ORD-2026-003",
        createdAt: "2026-11-20T10:15:00Z",
        status: "Chờ thanh toán",
        paymentStatus: "Chưa thanh toán",
        paymentMethod: "Chuyển khoản VietQR",
        carrier: "GHN Express",
        trackingCode: "VN556677",
        total: 3500000,
        subtotal: 3500000,
        shippingFee: 45000,
        discount: 0,
        customer: {
          fullName: "Nguyễn Văn A",
          phone: "0987xxxxxx",
          address: "Số 123 đường ABC, Phường X, Quận Y, TP. Hà Nội",
        },
        items: [
          {
            product: {
              id: "item-3",
              name: "Màn hình Gaming ASUS TUF 27 inch 165Hz IPS",
              sku: "SKU-MON-01",
              warranty: "24 Tháng",
              price: 3500000,
              image: "https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=120&q=80",
            },
            quantity: 1,
          },
        ],
      },
    ];
  });

  const [activeStatusTab, setActiveStatusTab] = useState("all");
  const [filterQuery, setFilterQuery] = useState("");
  const [selectedOrderForDetail, setSelectedOrderForDetail] = useState(null);
  const [showHistoryDropdown, setShowHistoryDropdown] = useState(true);
  const [feedback, setFeedback] = useState("");

  const navigate = useNavigate();
  const { addItem } = useCart();

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (activeStatusTab === "pending" && order.status !== "Chờ thanh toán") return false;
      if (activeStatusTab === "processing" && order.status !== "Đang xử lý") return false;
      if (activeStatusTab === "shipping" && order.status !== "Đang giao hàng") return false;
      if (activeStatusTab === "completed" && order.status !== "Hoàn tất") return false;
      if (activeStatusTab === "cancelled" && order.status !== "Đã hủy") return false;

      if (filterQuery) {
        const q = filterQuery.toLowerCase();
        const matchesId = order.id.toLowerCase().includes(q);
        const matchesProduct = order.items.some((item) =>
          item.product?.name?.toLowerCase().includes(q)
        );
        if (!matchesId && !matchesProduct) return false;
      }
      return true;
    });
  }, [orders, activeStatusTab, filterQuery]);

  function handleReorder(order) {
    order.items.forEach(({ product, quantity }) => {
      if (product) addItem(product, quantity || 1);
    });
    setFeedback(`Đã thêm các linh kiện từ đơn ${order.id} vào giỏ hàng.`);
    setTimeout(() => {
      setFeedback("");
      navigate("/cart");
    }, 800);
  }

  function handleCancelOrder(orderId) {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy đơn hàng #${orderId}?`)) return;
    const updated = orders.map((o) => (o.id === orderId ? { ...o, status: "Đã hủy" } : o));
    setOrders(updated);
    writeStorage("nova-orders", updated);
    if (selectedOrderForDetail?.id === orderId) {
      setSelectedOrderForDetail((prev) => ({ ...prev, status: "Đã hủy" }));
    }
    setFeedback(`Đã hủy đơn hàng #${orderId}.`);
    setTimeout(() => setFeedback(""), 2000);
  }

  // If viewing detailed order (Image 15)
  if (selectedOrderForDetail) {
    const o = selectedOrderForDetail;
    const isPending = o.status === "Chờ thanh toán";
    const isCompleted = o.status === "Hoàn tất";

    return (
      <div className="container page-wrap order-detail-wireframe-view">
        <button
          type="button"
          className="back-to-orders-btn"
          onClick={() => setSelectedOrderForDetail(null)}
        >
          &lt; Quay lại danh sách đơn hàng
        </button>

        <header className="order-detail-wireframe-head">
          <div className="head-title-row">
            <h1>Chi tiết đơn hàng #{o.id}</h1>
            <span className={`order-status-badge badge-${o.status === "Đang giao hàng" ? "shipping" : o.status === "Chờ thanh toán" ? "pending" : "completed"}`}>
              {o.status}
            </span>
          </div>
          <small className="head-date-tag">Ngày đặt: {new Date(o.createdAt).toLocaleDateString("vi-VN")}</small>
        </header>

        {/* Tiến trình vận chuyển */}
        <section className="order-stepper-card">
          <div className="stepper-card-header">
            <h3>Tiến trình vận chuyển</h3>
            <small className="stepper-sub">Cập nhật theo thời gian thực</small>
          </div>

          <div className="order-shipping-stepper">
            <div className="stepper-step is-done">
              <span className="stepper-icon">✓</span>
              <strong>Đặt hàng thành công</strong>
              <small>05/11/2026 · 09:00</small>
            </div>
            <div className="stepper-line is-done" />
            <div className="stepper-step is-done">
              <span className="stepper-icon">✓</span>
              <strong>Đã xác nhận &amp; Đóng gói</strong>
              <small>05/11/2026 · 10:30</small>
            </div>
            <div className="stepper-line is-done" />
            <div className="stepper-step is-active">
              <span className="stepper-icon">🕒</span>
              <strong>Đang vận chuyển ({o.carrier || "GHN/GHTK"})</strong>
              <small>Mã vận đơn: #{o.trackingCode || "VN123456"}</small>
              <small className="stepper-time">05/11/2026 · 16:45</small>
            </div>
            <div className="stepper-line" />
            <div className="stepper-step is-waiting">
              <span className="stepper-icon">○</span>
              <strong>Giao hàng thành công</strong>
              <small>Chờ cập nhật</small>
            </div>
          </div>

          <div className="order-shipping-history-accordion">
            <button
              type="button"
              className="accordion-toggle"
              onClick={() => setShowHistoryDropdown((v) => !v)}
            >
              • Lịch sử giao hàng {showHistoryDropdown ? "(đang mở)" : "(bấm để xem)"}
            </button>
            {showHistoryDropdown && (
              <ul className="accordion-history-logs">
                <li>05/11/2026 · 09:00 — Đặt hàng thành công</li>
                <li>05/11/2026 · 10:30 — Đã xác nhận, hoàn tất đóng gói</li>
                <li>05/11/2026 · 16:45 — {o.carrier || "GHN Express"} đã nhận hàng, đang vận chuyển</li>
              </ul>
            )}
          </div>
        </section>

        {/* Bảng linh kiện & thông tin nhận hàng */}
        <div className="order-detail-twocol-grid">
          <section className="order-parts-table-card">
            <table className="order-wireframe-items-table">
              <thead>
                <tr>
                  <th>Linh kiện / Sản phẩm</th>
                  <th>Bảo hành</th>
                  <th>Đơn giá</th>
                  <th>Số lượng</th>
                  <th>Tạm tính</th>
                </tr>
              </thead>
              <tbody>
                {o.items.map(({ product, quantity }, idx) => (
                  <tr key={idx}>
                    <td>
                      <div className="part-table-item">
                        <img src={product.image} alt={product.name} />
                        <div>
                          <strong>{product.name}</strong>
                          <small>[{product.sku || "SKU-PART"}]</small>
                        </div>
                      </div>
                    </td>
                    <td>{product.warranty || "36 Tháng"}</td>
                    <td>{formatPrice(product.price)}</td>
                    <td>{quantity}</td>
                    <td><strong>{formatPrice(product.price * quantity)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="order-bill-summary-rows">
              <div className="bill-row">
                <span>Tạm tính tiền hàng:</span>
                <strong>{formatPrice(o.subtotal || o.total)}</strong>
              </div>
              <div className="bill-row">
                <span>Phí vận chuyển:</span>
                <strong>{o.shippingFee ? formatPrice(o.shippingFee) : "Miễn phí"}</strong>
              </div>
              {o.discount > 0 && (
                <div className="bill-row is-discount">
                  <span>Mã giảm giá Voucher:</span>
                  <strong>-{formatPrice(o.discount)}</strong>
                </div>
              )}
              <div className="bill-row is-grand-total">
                <span>Tổng thanh toán cuối cùng (Đã gồm VAT):</span>
                <strong>{formatPrice(o.total)}</strong>
              </div>
            </div>
          </section>

          <aside className="order-customer-info-card">
            <div className="info-sub-box">
              <h3>Thông tin nhận hàng</h3>
              <p>
                <strong>{o.customer?.fullName || "Nguyễn Văn A"}</strong> · [{o.customer?.phone || "0987xxxxxx"}]
              </p>
              <p className="addr-text">
                [Địa chỉ giao hàng chi tiết]:<br />
                {o.customer?.address || "Số 123 đường ABC, Phường X, Quận Y, TP. Hà Nội"}
              </p>
            </div>

            <div className="info-sub-box">
              <h3>Phương thức thanh toán &amp; Vận chuyển</h3>
              <div className="meta-line">
                <span>Phương thức:</span>
                <strong>{o.paymentMethod || "Chuyển khoản VietQR"}</strong>
              </div>
              <div className="meta-line">
                <span>Trạng thái thanh toán:</span>
                <span className="paid-badge">{o.paymentStatus || "Đã thanh toán"}</span>
              </div>
              <div className="meta-line">
                <span>Đơn vị vận chuyển:</span>
                <strong>{o.carrier || "GHN Express"}</strong>
              </div>
            </div>
          </aside>
        </div>

        {/* Footer actions for order */}
        <footer className="order-detail-bottom-actions">
          {isPending && (
            <div className="pending-actions-wrap">
              <span className="action-state-tag">Chờ thanh toán</span>
              <button
                type="button"
                className="btn-cancel-order"
                onClick={() => handleCancelOrder(o.id)}
              >
                Hủy đơn hàng
              </button>
              <button
                type="button"
                className="btn-pay-now"
                onClick={() => navigate(`/checkout?placed=${o.id}`)}
              >
                Thanh toán ngay
              </button>
            </div>
          )}

          {isCompleted && (
            <div className="completed-actions-wrap">
              <span className="action-state-tag">Đã hoàn tất</span>
              <button
                type="button"
                className="btn-reorder-full"
                onClick={() => handleReorder(o)}
              >
                Mua lại đơn hàng (Thêm toàn bộ linh kiện đơn cũ vào giỏ)
              </button>
              <button
                type="button"
                className="btn-request-rma"
                onClick={() => navigate(`/support?orderId=${encodeURIComponent(o.id)}`)}
              >
                Yêu cầu bảo hành / Hỗ trợ kỹ thuật
              </button>
            </div>
          )}

          {!isPending && !isCompleted && (
            <div className="standard-actions-wrap">
              <button
                type="button"
                className="btn-reorder-full"
                onClick={() => handleReorder(o)}
              >
                Mua lại đơn hàng (Thêm linh kiện vào giỏ)
              </button>
              <button
                type="button"
                className="btn-request-rma"
                onClick={() => navigate(`/support?orderId=${encodeURIComponent(o.id)}`)}
              >
                Hỗ trợ kỹ thuật
              </button>
            </div>
          )}
        </footer>
      </div>
    );
  }

  // Standard Order List matching Image 4
  return (
    <div className="container page-wrap customer-orders-layout">
      <nav className="acct-breadcrumbs" aria-label="Breadcrumb">
        <Link to="/">Trang chủ</Link>
        <span>&gt;</span>
        <Link to="/account">Tài khoản</Link>
        <span>&gt;</span>
        <strong>Lịch sử đơn hàng</strong>
      </nav>

      <div className="customer-orders-split">
        {/* Left Sidebar matching wireframe */}
        <aside className="orders-sidebar-nav">
          <div className="sidebar-group-title">TÀI KHOẢN PCSTORE</div>
          <Link to="/account?tab=profile" className="sidebar-nav-item">
            <span>Hồ sơ cá nhân</span>
            <i>›</i>
          </Link>
          <Link to="/account?tab=password" className="sidebar-nav-item">
            <span>Đổi mật khẩu</span>
            <i>›</i>
          </Link>
          <Link to="/account?tab=addresses" className="sidebar-nav-item">
            <span>Số địa chỉ nhận hàng</span>
            <i>›</i>
          </Link>
          <Link to="/orders" className="sidebar-nav-item is-active">
            <span>Lịch sử đơn hàng</span>
            <i>›</i>
          </Link>
          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={async () => {
              try { await logoutAccount(); } catch { /* Clear the local session even when offline. */ }
              sessionStorage.clear();
              window.dispatchEvent(new Event("nova-auth-changed"));
              navigate("/login");
            }}
          >
            <span>Đăng xuất</span>
          </button>
        </aside>

        {/* Right Main Content */}
        <section className="orders-content-main">
          <header className="orders-content-header">
            <h1>Đơn hàng của tôi</h1>
          </header>

          {/* Filter Status Tabs */}
          <div className="orders-status-tabs-row">
            {[
              { id: "all", label: "Tất cả" },
              { id: "pending", label: "Chờ thanh toán (PENDING)" },
              { id: "processing", label: "Đang xử lý" },
              { id: "shipping", label: "Đang giao hàng" },
              { id: "completed", label: "Hoàn tất" },
              { id: "cancelled", label: "Đã hủy" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`order-tab-btn ${activeStatusTab === tab.id ? "is-active" : ""}`}
                onClick={() => setActiveStatusTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search bar & time filter */}
          <div className="orders-search-filter-bar">
            <div className="search-input-box">
              <span className="search-icon">⌕</span>
              <input
                type="text"
                placeholder="Tìm theo Mã đơn hàng hoặc Tên linh kiện..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
              />
            </div>
            <select className="time-filter-select">
              <option value="all">Tất cả thời gian</option>
              <option value="30days">30 ngày qua</option>
              <option value="6months">6 tháng qua</option>
              <option value="2026">Năm 2026</option>
            </select>
          </div>

          {feedback && <div className="toast" role="status"><span>✓</span> {feedback}</div>}

          {/* Order Cards List */}
          <div className="orders-cards-list">
            {filteredOrders.length === 0 ? (
              <div className="empty-orders-box">
                <span className="empty-icon">📦</span>
                <h3>Bạn chưa có đơn hàng nào phù hợp</h3>
                <p>Hãy khám phá các cấu hình PC Gaming &amp; linh kiện chính hãng mới nhất.</p>
                <Link to="/products" className="p7-btn-primary" style={{ marginTop: "8px" }}>
                  Mua sắm ngay
                </Link>
              </div>
            ) : (
              filteredOrders.map((order) => {
                const badgeTone = /hủy|cancel/i.test(order.status)
                  ? "is-cancelled"
                  : /hoàn tất|hoàn thành/i.test(order.status)
                  ? "is-completed"
                  : /đang giao|vận chuyển/i.test(order.status)
                  ? "is-shipping"
                  : "is-pending";
                return (
                <article className="order-wireframe-card" key={order.id}>
                  <header className="order-card-header">
                    <div className="order-code-group">
                      <strong>#{order.id}</strong>
                      <span className="order-date-text">
                        Ngày đặt: {new Date(order.createdAt).toLocaleDateString("vi-VN")}
                      </span>
                    </div>
                    <span className={`order-status-badge p8-status-badge ${badgeTone}`}>{order.status}</span>
                  </header>

                  <div className="order-card-items-list">
                    {order.items.map(({ product, quantity }, idx) => (
                      <div className="order-card-item-row" key={idx}>
                        <div className="item-thumb-box">
                          {product.image ? (
                            <img src={product.image} alt={product.name} />
                          ) : (
                            <div className="img-placeholder">
                              <small>Sản phẩm</small>
                              <small>60 × 60</small>
                            </div>
                          )}
                        </div>
                        <div className="item-meta-col">
                          <strong>{product.name}</strong>
                          <small>SKU: {product.sku || "Đang cập nhật"}</small>
                        </div>
                        <div className="item-qty-col">x{quantity}</div>
                        <div className="item-price-col">
                          <strong>{formatPrice(product.price)}</strong>
                        </div>
                      </div>
                    ))}
                  </div>

                  <footer className="order-card-footer">
                    <div className="order-total-price">
                      <span>Tổng tiền:</span>
                      <strong>{formatPrice(order.total)}</strong>
                    </div>

                    <div className="order-card-actions-row">
                      {order.status === "Chờ thanh toán" && (
                        <>
                          <button
                            type="button"
                            className="btn-order-cancel"
                            onClick={() => handleCancelOrder(order.id)}
                          >
                            Hủy đơn hàng
                          </button>
                          <button
                            type="button"
                            className="btn-order-pay-again"
                            onClick={() => navigate(`/checkout?placed=${order.id}`)}
                          >
                            Thanh toán lại
                          </button>
                        </>
                      )}

                      {order.status !== "Chờ thanh toán" && (
                        <button
                          type="button"
                          className="btn-order-reorder"
                          onClick={() => handleReorder(order)}
                        >
                          Mua lại đơn hàng (Thêm linh kiện vào giỏ)
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn-view-detail-link"
                        onClick={() => setSelectedOrderForDetail(order)}
                      >
                        Xem chi tiết đơn hàng &gt;
                      </button>
                    </div>
                  </footer>
                </article>
                );
              })
            )}
          </div>

          {/* Pagination bar */}
          <div className="orders-pagination-bar">
            <button type="button" className="page-nav-btn" disabled onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>&lt; Previous</button>
            <button type="button" className="page-num-btn is-active" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>1</button>
            <button type="button" className="page-nav-btn" disabled onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Next &gt;</button>
          </div>
        </section>
      </div>
    </div>
  );
}

function OrderProgress({ status }) {
  const steps = ["Chờ xác nhận", "Đang xử lý", "Đang giao", "Hoàn thành"];
  const currentStep = steps.indexOf(status);

  if (status === "Đã hủy") {
    return <section className="order-expanded-panel order-tracking-panel"><h3>Tiến độ đơn hàng</h3><p className="order-cancelled-state">Đơn hàng đã được hủy.</p><small>Thông tin này phản ánh trạng thái trong PCSTORE; chưa kết nối hệ thống vận chuyển bên ngoài.</small></section>;
  }

  return <section className="order-expanded-panel order-tracking-panel"><h3>Tiến độ đơn hàng</h3><ol className="order-timeline">{steps.map((step, index) => <li className={index < currentStep ? "is-complete" : index === currentStep ? "is-current" : ""} key={step}><span>{index < currentStep ? "✓" : index + 1}</span><strong>{step}</strong></li>)}</ol><small>Tiến độ xử lý theo trạng thái đơn hàng. Chưa tích hợp dữ liệu vận chuyển theo thời gian thực.</small></section>;
}

export function AssemblyRequestsPage() {
  const apiEnabled = isApiConfigured();
  const [requests, setRequests] = useState(() => apiEnabled ? [] : readStorage("nova-assembly-requests", []));
  const [loading, setLoading] = useState(apiEnabled);
  const [error, setError] = useState("");
  const statusLabels = { pending: "Chờ tư vấn", contacted: "Đã liên hệ", completed: "Đã hoàn thành", cancelled: "Đã hủy" };

  useEffect(() => {
    if (!apiEnabled) return;
    let active = true;
    fetchMyAssemblyRequests().then((items) => {
      if (active) setRequests(items);
    }).catch((failure) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [apiEnabled]);

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><Link to="/pc-assembly">Lắp ráp PC</Link><span>/</span><span>Yêu cầu của tôi</span></div>
      <div className="page-title">
        <h1>Yêu cầu lắp ráp của tôi</h1>
        <Link to="/pc-assembly" className="text-link">Gửi yêu cầu mới →</Link>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading && <p role="status">Đang tải yêu cầu…</p>}
      {!loading && !error && !requests.length && (
        <div className="empty-cart">
          <h2>Bạn chưa gửi yêu cầu lắp ráp nào</h2>
          <Link className="button-primary" to="/pc-assembly">Tìm hiểu dịch vụ lắp ráp</Link>
        </div>
      )}
      <div className="assembly-request-list">
        {requests.map((request) => (
          <article className="assembly-request-card" key={request.id}>
            <div className="assembly-request-head">
              <div><small>MÃ YÊU CẦU</small><strong>{request.id}</strong></div>
              <span>{statusLabels[request.status] || request.status}</span>
            </div>
            <div className="assembly-request-info">
              <span>Người liên hệ<strong>{request.customerName}</strong></span>
              <span>Điện thoại<strong>{request.phone}</strong></span>
              <span>Gói dịch vụ<strong>{request.serviceLevel === "stress-test" ? "Lắp ráp & kiểm tra chuyên sâu" : "Lắp ráp tiêu chuẩn"}</strong></span>
              <span>Ngày gửi<strong>{new Date(request.createdAt).toLocaleDateString("vi-VN")}</strong></span>
            </div>
            <div className="assembly-request-total">
              <span>{request.productIds.length} linh kiện · Dự toán {formatPrice(request.partsEstimate)}</span>
              <strong>Phí dịch vụ dự kiến {formatPrice(request.serviceFee)}</strong>
            </div>
            {request.needsCompatibilityReview && <p className="assembly-request-notes">Kỹ thuật viên cần kiểm tra tương thích.</p>}
            {request.notes && <p className="assembly-request-notes">Ghi chú: {request.notes}</p>}
          </article>
        ))}
      </div>
    </div>
  );
}
