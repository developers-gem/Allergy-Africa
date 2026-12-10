import { createBrowserRouter, Navigate } from "react-router";
import { RequireAuth } from "@/components/auth/RequireAuth.jsx";
import { SiteLayout } from "@/components/layout/SiteLayout.jsx";
import { ADMIN_PERMISSIONS } from "@/features/admin/adminNav.js";
import { AdminDenied } from "@/features/admin/AdminDenied.jsx";
import { HomePage } from "@/features/home/HomePage.jsx";

/** Permissions that open the admin area; each section checks its own permission and the server checks every route. */
const VENDOR_STAFF = ["vendor:verify", "vendor:verify_claims", "vendor:manage_any"];
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";
import { RouteErrorPage } from "@/pages/RouteErrorPage.jsx";

/** Code-split route: loads the module on first navigation. */
const page = (load, name) => () => load().then((m) => ({ Component: m[name] }));
/** Code-split route that requires a signed-in user (and optionally a permission). */
const guarded = (load, name, permission) => () =>
  load().then((m) => {
    const Page = m[name];
    return {
      Component: () => (
        <RequireAuth permission={permission}>
          <Page />
        </RequireAuth>
      ),
    };
  });

/** Admin section page: inside the admin shell, a missing permission shows a short notice there. */
const adminGuarded = (load, name, permission) => () =>
  load().then((m) => {
    const Page = m[name];
    return {
      Component: () => (
        <RequireAuth permission={permission} denied={<AdminDenied />}>
          <Page />
        </RequireAuth>
      ),
    };
  });

export const routes = [
  {
    element: <SiteLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "checker", lazy: page(() => import("@/features/checker/CheckerPage.jsx"), "CheckerPage") },
      { path: "dishes", lazy: page(() => import("@/features/dishes/DishesPage.jsx"), "DishesPage") },
      { path: "dishes/:slug", lazy: page(() => import("@/features/dishes/DishPage.jsx"), "DishPage") },
      { path: "ingredients", lazy: page(() => import("@/features/ingredients/IngredientsPage.jsx"), "IngredientsPage") },
      { path: "ingredients/:slug", lazy: page(() => import("@/features/ingredients/IngredientPage.jsx"), "IngredientPage") },
      { path: "allergens", lazy: page(() => import("@/features/allergens/AllergensPage.jsx"), "AllergensPage") },
      { path: "allergens/:slug", lazy: page(() => import("@/features/allergens/AllergenPage.jsx"), "AllergenPage") },
      { path: "learn", lazy: page(() => import("@/features/learn/ArticlesPage.jsx"), "ArticlesPage") },
      { path: "learn/:slug", lazy: page(() => import("@/features/learn/ArticlePage.jsx"), "ArticlePage") },
      { path: "languages", lazy: page(() => import("@/features/languages/LanguagesPage.jsx"), "LanguagesPage") },
      { path: "languages/:code", lazy: page(() => import("@/features/languages/LanguagesPage.jsx"), "LanguagesPage") },
      { path: "vendors", lazy: page(() => import("@/features/vendors/VendorsPage.jsx"), "VendorsPage") },
      { path: "vendors/:slug", lazy: page(() => import("@/features/vendors/VendorPage.jsx"), "VendorPage") },
      { path: "vendor-dashboard", lazy: guarded(() => import("@/features/vendor-dashboard/DashboardPage.jsx"), "DashboardPage") },
      { path: "vendor-dashboard/:id", lazy: guarded(() => import("@/features/vendor-dashboard/ManageVendorPage.jsx"), "ManageVendorPage") },
      { path: "community", lazy: page(() => import("@/features/community/CommunityPage.jsx"), "CommunityPage") },
      { path: "community/ask", lazy: guarded(() => import("@/features/community/AskPage.jsx"), "AskPage") },
      { path: "community/questions/:id", lazy: page(() => import("@/features/community/QuestionPage.jsx"), "QuestionPage") },
      { path: "community/members/:id", lazy: page(() => import("@/features/community/MemberPage.jsx"), "MemberPage") },
      { path: "notifications", lazy: guarded(() => import("@/features/notifications/NotificationsPage.jsx"), "NotificationsPage") },
      { path: "feedback", lazy: page(() => import("@/features/feedback/FeedbackPage.jsx"), "FeedbackPage") },
      { path: "privacy", lazy: page(() => import("@/features/legal/LegalPage.jsx"), "PrivacyPage") },
      { path: "privacy-policy", lazy: page(() => import("@/features/legal/LegalPage.jsx"), "PrivacyPage") },
      { path: "terms", lazy: page(() => import("@/features/legal/LegalPage.jsx"), "TermsPage") },
      { path: "terms-and-conditions", lazy: page(() => import("@/features/legal/LegalPage.jsx"), "TermsPage") },
      { path: "login", lazy: page(() => import("@/features/auth/LoginPage.jsx"), "LoginPage") },
      { path: "register", lazy: page(() => import("@/features/auth/RegisterPage.jsx"), "RegisterPage") },
      { path: "forgot-password", lazy: page(() => import("@/features/auth/ForgotPasswordPage.jsx"), "ForgotPasswordPage") },
      { path: "reset-password", lazy: page(() => import("@/features/auth/ResetPasswordPage.jsx"), "ResetPasswordPage") },
      { path: "verify-email", lazy: page(() => import("@/features/auth/VerifyEmailPage.jsx"), "VerifyEmailPage") },
      { path: "confirm-email", lazy: page(() => import("@/features/auth/VerifyEmailPage.jsx"), "ConfirmEmailChangePage") },
      { path: "delete-user", lazy: page(() => import("@/features/auth/DeleteUserPage.jsx"), "DeleteUserPage") },
      {
        path: "account",
        lazy: guarded(() => import("@/features/account/AccountLayout.jsx"), "AccountLayout"),
        children: [
          { index: true, lazy: page(() => import("@/features/account/AccountOverview.jsx"), "AccountOverview") },
          { path: "profile", lazy: page(() => import("@/features/account/ProfilePage.jsx"), "ProfilePage") },
          { path: "allergies", lazy: page(() => import("@/features/account/AllergyProfilePage.jsx"), "AllergyProfilePage") },
          { path: "saved", lazy: page(() => import("@/features/account/SavedPage.jsx"), "SavedPage") },
          { path: "community", lazy: page(() => import("@/features/account/CommunityActivityPage.jsx"), "CommunityActivityPage") },
          { path: "notifications", lazy: page(() => import("@/features/account/NotificationSettingsPage.jsx"), "NotificationSettingsPage") },
          { path: "ai-history", lazy: page(() => import("@/features/account/AiHistoryPage.jsx"), "AiHistoryPage") },
          { path: "ai-history/:id", lazy: page(() => import("@/features/account/AiHistoryItemPage.jsx"), "AiHistoryItemPage") },
          { path: "security", lazy: page(() => import("@/features/account/SecurityPage.jsx"), "SecurityPage") },
          { path: "sessions", lazy: page(() => import("@/features/account/SessionsPage.jsx"), "SessionsPage") },
          { path: "deactivate", lazy: page(() => import("@/features/account/DeactivatePage.jsx"), "DeactivatePage") },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  {
    // The administration area has its own shell (header and sidebar), separate from the public site.
    path: "admin",
    errorElement: <RouteErrorPage />,
    lazy: guarded(() => import("@/features/admin/AdminLayout.jsx"), "AdminLayout", ADMIN_PERMISSIONS),
    children: [
      { index: true, lazy: page(() => import("@/features/admin/dashboard/AdminDashboardPage.jsx"), "AdminDashboardPage") },
      { path: "users", lazy: adminGuarded(() => import("@/features/admin/AdminUsersPage.jsx"), "AdminUsersPage", "user:manage") },
      { path: "roles", lazy: adminGuarded(() => import("@/features/admin/AdminRolesPage.jsx"), "AdminRolesPage", "user:manage") },
      {
        path: "content",
        lazy: adminGuarded(() => import("@/features/admin/content/ContentLayout.jsx"), "ContentLayout", "content:write"),
        children: [
          { index: true, element: <Navigate to="/admin/content/dishes" replace /> },
          { path: ":type", lazy: page(() => import("@/features/admin/content/ContentListPage.jsx"), "ContentListPage") },
          { path: ":type/:id", lazy: page(() => import("@/features/admin/content/ContentEditPage.jsx"), "ContentEditPage") },
        ],
      },
      { path: "languages", lazy: adminGuarded(() => import("@/features/admin/languages/AdminLanguagesPage.jsx"), "AdminLanguagesPage", "translation:write") },
      { path: "languages/phrases", lazy: adminGuarded(() => import("@/features/admin/languages/AdminPhrasesPage.jsx"), "AdminPhrasesPage", "translation:write") },
      { path: "languages/:code", lazy: adminGuarded(() => import("@/features/admin/languages/AdminLanguagePage.jsx"), "AdminLanguagePage", "translation:write") },
      { path: "vendors", lazy: adminGuarded(() => import("@/features/admin/vendors/AdminVendorsPage.jsx"), "AdminVendorsPage", VENDOR_STAFF) },
      { path: "vendors/reports", lazy: adminGuarded(() => import("@/features/admin/vendors/AdminVendorReportsPage.jsx"), "AdminVendorReportsPage", "vendor:verify") },
      { path: "vendors/:id", lazy: adminGuarded(() => import("@/features/admin/vendors/AdminVendorPage.jsx"), "AdminVendorPage", VENDOR_STAFF) },
      {
        path: "community",
        lazy: adminGuarded(() => import("@/features/admin/community/CommunityAdminLayout.jsx"), "CommunityAdminLayout", "moderation:manage"),
        children: [
          { index: true, lazy: page(() => import("@/features/admin/community/CommunityQueuePage.jsx"), "CommunityQueuePage") },
          { path: "posts/:type/:id", lazy: page(() => import("@/features/admin/community/CommunityPostPage.jsx"), "CommunityPostPage") },
          { path: "reports", lazy: page(() => import("@/features/admin/community/CommunityReportsPage.jsx"), "CommunityReportsPage") },
          { path: "members", lazy: page(() => import("@/features/admin/community/CommunityMembersPage.jsx"), "CommunityMembersPage") },
          { path: "members/:id", lazy: page(() => import("@/features/admin/community/CommunityMemberPage.jsx"), "CommunityMemberPage") },
          { path: "log", lazy: page(() => import("@/features/admin/community/CommunityLogPage.jsx"), "CommunityLogPage") },
        ],
      },
      { path: "ai", lazy: adminGuarded(() => import("@/features/admin/AiUsagePage.jsx"), "AiUsagePage", "ai:view") },
      { path: "ai/analyses", lazy: adminGuarded(() => import("@/features/admin/ai/AiAnalysesPage.jsx"), "AiAnalysesPage", "ai:view") },
      { path: "ai/analyses/:id", lazy: adminGuarded(() => import("@/features/admin/ai/AiAnalysisPage.jsx"), "AiAnalysisPage", "ai:view") },
      { path: "reports", lazy: adminGuarded(() => import("@/features/admin/AdminReportsPage.jsx"), "AdminReportsPage", ["moderation:manage", "vendor:verify"]) },
      { path: "feedback", lazy: adminGuarded(() => import("@/features/admin/AdminFeedbackPage.jsx"), "AdminFeedbackPage", "feedback:manage") },
      { path: "announcements", lazy: adminGuarded(() => import("@/features/admin/AdminAnnouncementsPage.jsx"), "AdminAnnouncementsPage", "notification:send") },
      { path: "audit", lazy: adminGuarded(() => import("@/features/admin/AuditLogPage.jsx"), "AuditLogPage", "audit:view") },
      { path: "settings", lazy: adminGuarded(() => import("@/features/admin/AdminSettingsPage.jsx"), "AdminSettingsPage", "settings:view") },
      { path: "*", element: <AdminDenied title="Page not found" message="There is no admin page at this address." /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);



