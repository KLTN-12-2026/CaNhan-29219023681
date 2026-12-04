import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { CartProvider } from "./context/CartContext.jsx";
import { StoreLayout } from "./components/StoreLayout.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { CatalogPage, ComparePage } from "./pages/CatalogPage.jsx";
import { ProductPage } from "./pages/ProductPage.jsx";
import { CartPage } from "./pages/CartPage.jsx";



import { CustomerOrdersPage } from "./pages/orders/CustomerOrdersPage.jsx";


import { ForbiddenPage } from "./pages/ForbiddenPage.jsx";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { PromotionsPage } from "./pages/PromotionsPage.jsx";

import { InfoPage } from "./pages/InfoPage.jsx";

const BuilderPage = lazy(() => import("./pages/BuilderPage.jsx").then(module => ({ default: module.BuilderPage })));
const AiBuilderPage = lazy(() => import("@ai/AiBuilderPage.jsx").then(module => ({ default: module.AiBuilderPage })));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage.jsx").then(module => ({ default: module.CheckoutPage })));
const CustomerSupportPage = lazy(() => import("./pages/CustomerSupportPage.jsx").then(module => ({ default: module.CustomerSupportPage })));
const OrderDetailPage = lazy(() => import("./pages/OrderDetailPage.jsx").then(module => ({ default: module.OrderDetailPage })));
const PcAssemblyPage = lazy(() => import("./pages/PcAssemblyPage.jsx").then(module => ({ default: module.PcAssemblyPage })));
const AccountPage = lazy(() => import("./pages/AccountPages.jsx").then((module) => ({ default: module.AccountPage })));
const AssemblyRequestsPage = lazy(() => import("./pages/AccountPages.jsx").then((module) => ({ default: module.AssemblyRequestsPage })));
const StaffLayout = lazy(() => import("./pages/staff/StaffLayout.jsx").then((module) => ({ default: module.StaffLayout })));
const StaffDashboardPage = lazy(() => import("./pages/staff/StaffDashboardPage.jsx").then((module) => ({ default: module.StaffDashboardPage })));
const StaffOrdersPage = lazy(() => import("./pages/staff/StaffOrdersPage.jsx").then((module) => ({ default: module.StaffOrdersPage })));
const StaffSupportPage = lazy(() => import("./pages/staff/StaffSupportPage.jsx").then((module) => ({ default: module.StaffSupportPage })));
const StaffInventoryPage = lazy(() => import("./pages/staff/StaffInventoryPage.jsx").then((module) => ({ default: module.StaffInventoryPage })));
const StaffAssemblyPage = lazy(() => import("./pages/staff/StaffAssemblyPage.jsx").then((module) => ({ default: module.StaffAssemblyPage })));
const ManagerLayout = lazy(() => import("./pages/manager/ManagerLayout.jsx").then((module) => ({ default: module.ManagerLayout })));
const ManagerProductsPage = lazy(() => import("./pages/manager/ManagerProductsPage.jsx").then((module) => ({ default: module.ManagerProductsPage })));
const ManagerAiPage = lazy(() => import("@ai/ManagerAiPage.jsx").then((module) => ({ default: module.ManagerAiPage })));
const ManagerReportsPage = lazy(() => import("./pages/manager/ManagerReportsPage.jsx").then((module) => ({ default: module.ManagerReportsPage })));
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout.jsx").then((module) => ({ default: module.AdminLayout })));
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage.jsx").then((module) => ({ default: module.AdminUsersPage })));
const AdminPermissionsPage = lazy(() => import("./pages/admin/AdminPermissionsPage.jsx").then((module) => ({ default: module.AdminPermissionsPage })));
const AdminSystemPage = lazy(() => import("./pages/admin/AdminSystemPage.jsx").then((module) => ({ default: module.AdminSystemPage })));

function getSessionAuth() {
  const role = (sessionStorage.getItem("nova-role") || "").toLowerCase();
  const hasSession = Boolean(
    sessionStorage.getItem("nova-access-token") || sessionStorage.getItem("nova-auth-user"),
  );
  return { hasSession, role };
}

function RoleRoute({ allowedRoles, children }) {
  const location = useLocation();
  const { hasSession, role } = getSessionAuth();

  if (!hasSession || !role) {
    const returnUrl = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?returnUrl=${returnUrl}`} replace />;
  }

  if (!allowedRoles.includes(role)) {
    return <ForbiddenPage />;
  }

  return children;
}

function ManagerOrAdminLayout() {
  const { role } = getSessionAuth();
  return role === "admin" ? <AdminLayout /> : <ManagerLayout />;
}

export default function App() {
  return (
    <BrowserRouter>
      <CartProvider>
        <Suspense fallback={<p className="container page-wrap" role="status">Đang tải trang…</p>}>
          <Routes>
            <Route element={<StoreLayout />}>
              {/* Public Storefront Routes */}
              <Route path="/" element={<HomePage />} />
              <Route path="/products" element={<CatalogPage />} />
              <Route path="/category/:category" element={<CatalogPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/products/:productId" element={<ProductPage />} />
              <Route path="/pc-builder" element={<BuilderPage />} />
              <Route path="/build-pc" element={<BuilderPage />} />
              <Route path="/ai-builder" element={<AiBuilderPage />} />
              <Route path="/promotions" element={<PromotionsPage />} />
              <Route path="/pc-assembly" element={<PcAssemblyPage />} />
              <Route path="/about" element={<InfoPage topic="about" />} />
              <Route path="/terms" element={<InfoPage topic="terms" />} />
              <Route path="/privacy" element={<InfoPage topic="privacy" />} />
              <Route path="/showroom" element={<InfoPage topic="showroom" />} />
              <Route path="/warranty" element={<InfoPage topic="warranty" />} />

              {/* Unified Auth Routes */}
              <Route path="/login" element={<AccountPage initialMode="login" />} />
              <Route path="/register" element={<AccountPage initialMode="register" />} />
              <Route path="/403" element={<ForbiddenPage />} />

              {/* Customer-Only Shopping & Checkout Routes */}
              <Route
                path="/cart"
                element={
                  <RoleRoute allowedRoles={["customer"]}>
                    <CartPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/checkout"
                element={
                  <RoleRoute allowedRoles={["customer"]}>
                    <CheckoutPage />
                  </RoleRoute>
                }
              />

              {/* Authenticated User Routes */}
              <Route
                path="/account"
                element={
                  <RoleRoute allowedRoles={["customer", "staff", "manager", "admin"]}>
                    <AccountPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/account/orders"
                element={
                  <RoleRoute allowedRoles={["customer"]}>
                    <CustomerOrdersPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/account/orders/:orderId"
                element={
                  <RoleRoute allowedRoles={["customer"]}>
                    <OrderDetailPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/orders"
                element={
                  <RoleRoute allowedRoles={["customer"]}>
                    <CustomerOrdersPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/orders/:orderId"
                element={
                  <RoleRoute allowedRoles={["customer"]}>
                    <OrderDetailPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/support"
                element={
                  <RoleRoute allowedRoles={["customer", "staff", "manager", "admin"]}>
                    <CustomerSupportPage />
                  </RoleRoute>
                }
              />
              <Route
                path="/assembly-requests"
                element={
                  <RoleRoute allowedRoles={["customer", "staff", "manager", "admin"]}>
                    <AssemblyRequestsPage />
                  </RoleRoute>
                }
              />

              {/* Strict Role-Separated Workspaces */}
              <Route
                path="/manager"
                element={
                  <RoleRoute allowedRoles={["manager", "admin"]}>
                    <Navigate to="/manager/reports" replace />
                  </RoleRoute>
                }
              />
              <Route
                path="/manager/dashboard"
                element={
                  <RoleRoute allowedRoles={["manager", "admin"]}>
                    <Navigate to="/manager/reports" replace />
                  </RoleRoute>
                }
              />
              <Route
                path="/manager/*"
                element={
                  <RoleRoute allowedRoles={["manager", "admin"]}>
                    <Navigate to="/manager/reports" replace />
                  </RoleRoute>
                }
              />

              <Route
                path="/admin"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Navigate to="/admin/users" replace />
                  </RoleRoute>
                }
              />
              <Route
                path="/admin/dashboard"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Navigate to="/admin/users" replace />
                  </RoleRoute>
                }
              />
              <Route
                path="/admin/*"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Navigate to="/admin/users" replace />
                  </RoleRoute>
                }
              />

              <Route path="*" element={<NotFoundPage />} />
            </Route>

            {/* Dedicated Admin Users & System Routes (UC14 & UC15 — RBAC: Admin ONLY) */}
            <Route
              path="/admin/users"
              element={
                <RoleRoute allowedRoles={["admin"]}>
                  <AdminLayout />
                </RoleRoute>
              }
            >
              <Route index element={<AdminUsersPage />} />
            </Route>
            <Route
              path="/admin/system"
              element={
                <RoleRoute allowedRoles={["admin"]}>
                  <AdminLayout />
                </RoleRoute>
              }
            >
              <Route index element={<AdminSystemPage />} />
            </Route>
            <Route
              path="/admin/permissions"
              element={
                <RoleRoute allowedRoles={["admin"]}>
                  <AdminLayout />
                </RoleRoute>
              }
            >
              <Route index element={<AdminPermissionsPage />} />
            </Route>

            {/* Dedicated Manager Products, AI & Reports Routes (UC11, UC12 & UC13 — RBAC: Manager & Admin ONLY) */}
            <Route
              path="/manager/products"
              element={
                <RoleRoute allowedRoles={["manager", "admin"]}>
                  <ManagerOrAdminLayout />
                </RoleRoute>
              }
            >
              <Route index element={<ManagerProductsPage />} />
              <Route path=":productId/edit" element={<ManagerProductsPage />} />
            </Route>
            <Route
              path="/manager/ai"
              element={
                <RoleRoute allowedRoles={["manager", "admin"]}>
                  <ManagerOrAdminLayout />
                </RoleRoute>
              }
            >
              <Route index element={<ManagerAiPage />} />
            </Route>
            <Route
              path="/manager/reports"
              element={
                <RoleRoute allowedRoles={["manager", "admin"]}>
                  <ManagerOrAdminLayout />
                </RoleRoute>
              }
            >
              <Route index element={<ManagerReportsPage />} />
            </Route>

            {/* Dedicated Staff Workspace (Isolated Layout — no Storefront Header/Footer) */}
            <Route
              path="/staff"
              element={
                <RoleRoute allowedRoles={["staff", "manager", "admin"]}>
                  <StaffLayout />
                </RoleRoute>
              }
            >
              <Route index element={<Navigate to="/staff/dashboard" replace />} />
              <Route path="dashboard" element={<StaffDashboardPage />} />
              <Route path="orders" element={<StaffOrdersPage />} />
              <Route path="support" element={<StaffSupportPage />} />
              <Route path="chats" element={<Navigate to="/staff/support" replace />} />
              <Route path="inventory" element={<StaffInventoryPage />} />
              <Route path="assembly" element={<StaffAssemblyPage />} />
              <Route path="*" element={<Navigate to="/staff/dashboard" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </CartProvider>
    </BrowserRouter>
  );
}
