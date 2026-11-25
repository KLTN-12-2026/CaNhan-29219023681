import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { CartProvider } from "./context/CartContext.jsx";
import { StoreLayout } from "./components/StoreLayout.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { CatalogPage } from "./pages/CatalogPage.jsx";
import { ProductPage } from "./pages/ProductPage.jsx";
import { CartPage } from "./pages/CartPage.jsx";
import { CheckoutPage } from "./pages/CheckoutPage.jsx";
import { BuilderPage } from "./pages/BuilderPage.jsx";
import { AiBuilderPage } from "./pages/AiBuilderPage.jsx";
import { AccountPage, AssemblyRequestsPage, OrdersPage } from "./pages/AccountPages.jsx";
import { AdminPage } from "./pages/AdminPage.jsx";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { PromotionsPage } from "./pages/PromotionsPage.jsx";
import { PcAssemblyPage } from "./pages/PcAssemblyPage.jsx";
import "./styles.css";

export default function App() {
  return (
    <BrowserRouter>
      <CartProvider>
        <Routes>
          <Route element={<StoreLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/products" element={<CatalogPage />} />
            <Route path="/products/:productId" element={<ProductPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/pc-builder" element={<BuilderPage />} />
            <Route path="/ai-builder" element={<AiBuilderPage />} />
            <Route path="/promotions" element={<PromotionsPage />} />
            <Route path="/pc-assembly" element={<PcAssemblyPage />} />
            <Route path="/assembly-requests" element={<AssemblyRequestsPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/category/:category" element={<CatalogPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </CartProvider>
    </BrowserRouter>
  );
}
