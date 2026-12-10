import { http, unwrap, unwrapPage } from "./http.js";

const params = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== "" && v !== null));
const list = (v) => (Array.isArray(v) && v.length ? v.join(",") : undefined);

export const authApi = {
  register: (body) => http.post("/auth/register", body).then(unwrap),
  login: (body) => http.post("/auth/login", body).then(unwrap),
  logout: () => http.post("/auth/logout"),
  logoutAll: () => http.post("/auth/logout-all"),
  me: () => http.get("/auth/me").then(unwrap),
  verifyEmail: (token) => http.post("/auth/verify-email", { token }).then(unwrap),
  resendVerification: () => http.post("/auth/resend-verification").then(unwrap),
  forgotPassword: (email) => http.post("/auth/forgot-password", { email }).then(unwrap),
  resetPassword: (body) => http.post("/auth/reset-password", body).then(unwrap),
  confirmEmailChange: (token) => http.post("/auth/confirm-email-change", { token }).then(unwrap),
  deleteUser: (email) => http.post("/auth/delete-user", { email }).then(unwrap),
  confirmDeleteUser: (token) => http.post("/auth/confirm-delete-user", { token }).then(unwrap),
};

export const accountApi = {
  update: (body) => http.patch("/users/me", body).then(unwrap),
  uploadAvatar: (file) => {
    const form = new FormData();
    form.append("avatar", file);
    return http.put("/users/me/avatar", form).then(unwrap);
  },
  removeAvatar: () => http.delete("/users/me/avatar").then(unwrap),
  changePassword: (body) => http.post("/users/me/password", body).then(unwrap),
  changeEmail: (body) => http.post("/users/me/email", body).then(unwrap),
  deactivate: (body) => http.post("/users/me/deactivate", body),
  sessions: () => http.get("/users/me/sessions").then(unwrap),
  revokeSession: (id) => http.delete(`/users/me/sessions/${id}`),
  revokeOtherSessions: () => http.post("/users/me/sessions/revoke-others").then(unwrap),
  dashboard: () => http.get("/users/me/dashboard").then(unwrap),
  allergyProfile: () => http.get("/users/me/allergy-profile").then(unwrap),
  saveAllergyProfile: (body) => http.put("/users/me/allergy-profile", body).then(unwrap),
  deleteAllergyProfile: () => http.delete("/users/me/allergy-profile"),
  saved: ({ type, page, limit } = {}) => http.get("/users/me/saved", { params: params({ type, page, limit }) }).then(unwrapPage),
  savedIds: (type) => http.get("/users/me/saved/ids", { params: { type } }).then(unwrap),
  save: (type, id) => http.put(`/users/me/saved/${type}/${id}`).then(unwrap),
  unsave: (type, id) => http.delete(`/users/me/saved/${type}/${id}`).then(unwrap),
};

export const adminApi = {
  dashboard: ({ from, to } = {}) => http.get("/admin/dashboard", { params: params({ from, to }) }).then(unwrap),
  users: ({ q, role, status, verified, from, to, sort, page, limit } = {}) => http.get("/admin/users", { params: params({ q, role, status, verified, from, to, sort, page, limit }) }).then(unwrapPage),
  createUser: (body) => http.post("/admin/users", body).then(unwrap),
  bulkUsers: (body) => http.post("/admin/users/bulk", body).then(unwrap),
  deleteUser: (id, body) => http.delete(`/admin/users/${id}`, { data: body }).then(unwrap),
  resendInvite: (id) => http.post(`/admin/users/${id}/resend-invite`).then(unwrap),
  roles: () => http.get("/admin/roles").then(unwrap),
  setRole: (id, role) => http.patch(`/admin/users/${id}/role`, { role }).then(unwrap),
  setStatus: (id, body) => http.patch(`/admin/users/${id}/status`, body).then(unwrap),
  revokeSessions: (id) => http.post(`/admin/users/${id}/revoke-sessions`).then(unwrap),
  personalData: (id, reason) => http.post(`/admin/users/${id}/personal-data`, { reason }).then(unwrap),
  auditLogs: ({ action, prefix, user, from, to, page, limit } = {}) => http.get("/admin/audit-logs", { params: params({ action, prefix, user, from, to, page, limit }) }).then(unwrapPage),
  auditActions: () => http.get("/admin/audit-logs/actions").then(unwrap),
  reports: ({ source, status, priority, from, to, page, limit } = {}) => http.get("/admin/reports", { params: params({ source, status, priority, from, to, page, limit }) }).then(unwrapPage),
  feedback: ({ q, status, category, from, to, page, limit } = {}) => http.get("/admin/feedback", { params: params({ q, status, category, from, to, page, limit }) }).then(unwrapPage),
  updateFeedback: (id, body) => http.patch(`/admin/feedback/${id}`, body).then(unwrap),
  bulkFeedback: (body) => http.post("/admin/feedback/bulk", body).then(unwrap),
  deleteFeedback: (id) => http.delete(`/admin/feedback/${id}`),
  announcements: ({ page, limit } = {}) => http.get("/admin/announcements", { params: params({ page, limit }) }).then(unwrapPage),
  previewAudience: (audience) => http.post("/admin/announcements/preview", { audience }).then(unwrap),
  sendAnnouncement: (body) => http.post("/admin/announcements", body).then(unwrap),
  withdrawAnnouncement: (id) => http.delete(`/admin/announcements/${id}`).then(unwrap),
  settings: () => http.get("/admin/settings").then(unwrap),
  saveSettings: (body) => http.put("/admin/settings", body).then(unwrap),
  aiAnalyses: ({ q, mode, who, user, feedback, injection, emergency, from, to, page, limit } = {}) =>
    http.get("/admin/ai/analyses", { params: params({ q, mode, who, user, feedback, injection, emergency, from, to, page, limit }) }).then(unwrapPage),
  aiAnalysis: (id) => http.get(`/admin/ai/analyses/${id}`).then(unwrap),
  deleteAiAnalysis: (id, reason) => http.delete(`/admin/ai/analyses/${id}`, { data: { reason } }),
  communityBulk: (body) => http.post("/admin/community/bulk", body).then(unwrap),
  contentBulkStatus: (type, body) => http.post(`/admin/content/${type}/bulk-status`, body).then(unwrap),
};

/**
 * Downloads a CSV export (the server checks permissions and audits every export). Returns how many
 * rows were included and whether the 10,000-row limit cut the file short.
 */
export async function downloadCsv(path, query = {}) {
  // As text (not blob) so an error response's JSON message can be read.
  const res = await http.get(path, { params: params(query), responseType: "text", timeout: 120_000 });
  const name = /filename="([^"]+)"/.exec(res.headers["content-disposition"] ?? "")?.[1] ?? "export.csv";
  const url = URL.createObjectURL(new Blob([res.data], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { rows: Number(res.headers["x-export-rows"] ?? 0), truncated: res.headers["x-export-truncated"] === "true", name };
}

export const platformApi = {
  publicSettings: () => http.get("/settings/public").then(unwrap),
  sendFeedback: (body) => http.post("/feedback", body).then(unwrap),
};

const slug = (s) => encodeURIComponent(s);

export const contentApi = {
  allergens: () => http.get("/allergens").then(unwrap),
  allergen: (s) => http.get(`/allergens/${slug(s)}`).then(unwrap),
  dishes: ({ q, exclude, contains, country, region, cuisine, ingredient, page, limit } = {}) =>
    http
      .get("/dishes", { params: params({ q, exclude: list(exclude), contains: list(contains), country: list(country), region: list(region), cuisine: list(cuisine), ingredient, page, limit }) })
      .then(unwrapPage),
  dishFacets: () => http.get("/dishes/facets").then(unwrap),
  dish: (s) => http.get(`/dishes/${slug(s)}`).then(unwrap),
  ingredients: ({ q, allergen, category, page, limit } = {}) => http.get("/ingredients", { params: params({ q, allergen: list(allergen), category, page, limit }) }).then(unwrapPage),
  ingredient: (s) => http.get(`/ingredients/${slug(s)}`).then(unwrap),
  cuisines: () => http.get("/cuisines").then(unwrap),
  articles: ({ q, category, allergen, page, limit } = {}) => http.get("/articles", { params: params({ q, category, allergen: list(allergen), page, limit }) }).then(unwrapPage),
  article: (s) => http.get(`/articles/${slug(s)}`).then(unwrap),
  reference: () => http.get("/reference").then(unwrap),
  languages: (flag, { q, region, country } = {}) => http.get("/languages", { params: params({ flag, q, region, country }) }).then(unwrap),
  language: (code, { dialect } = {}) => http.get(`/languages/${encodeURIComponent(code)}`, { params: params({ dialect }) }).then(unwrap),
  languageIngredients: (code, { q, dialect, page, limit } = {}) => http.get(`/languages/${encodeURIComponent(code)}/ingredients`, { params: params({ q, dialect, page, limit }) }).then(unwrapPage),
  languageDishes: (code, { q, dialect, page, limit } = {}) => http.get(`/languages/${encodeURIComponent(code)}/dishes`, { params: params({ q, dialect, page, limit }) }).then(unwrapPage),
  dialects: ({ q, language } = {}) => http.get("/dialects", { params: params({ q, language }) }).then(unwrap),
  phrase: (key) => http.get(`/phrases/${encodeURIComponent(key)}`).then(unwrap),
};

/** Food-knowledge CMS (/admin/content/:type). `type` is one of dishes, ingredients, synonyms, allergens, variations, cuisines, articles. */
export const contentAdminApi = {
  list: (type, { q, status, verification, sort, ingredient, dish, page, limit } = {}) =>
    http.get(`/admin/content/${type}`, { params: params({ q, status, verification, sort, ingredient, dish, page, limit }) }).then(unwrapPage),
  get: (type, id) => http.get(`/admin/content/${type}/${id}`).then(unwrap),
  create: (type, body) => http.post(`/admin/content/${type}`, body).then(unwrap),
  update: (type, id, body) => http.put(`/admin/content/${type}/${id}`, body).then(unwrap),
  setStatus: (type, id, status) => http.patch(`/admin/content/${type}/${id}/status`, { status }).then(unwrap),
  setVerification: (type, id, body) => http.patch(`/admin/content/${type}/${id}/verification`, body).then(unwrap),
  remove: (type, id) => http.delete(`/admin/content/${type}/${id}`),
  uploadImage: (id, file, { alt, credit, license }) => {
    const form = new FormData();
    form.append("alt", alt);
    if (credit) form.append("credit", credit);
    if (license) form.append("license", license);
    form.append("image", file);
    return http.post(`/admin/content/dishes/${id}/images`, form).then(unwrap);
  },
  updateImage: (id, imageId, body) => http.patch(`/admin/content/dishes/${id}/images/${imageId}`, body).then(unwrap),
  removeImage: (id, imageId) => http.delete(`/admin/content/dishes/${id}/images/${imageId}`).then(unwrap),
};

const imageForm = (file, alt) => {
  const form = new FormData();
  form.append("alt", alt);
  form.append("image", file);
  return form;
};

export const vendorApi = {
  list: ({ q, dish, type, country, city, avoid, hideDeclaring, identity, claims, featured, sort, page, limit } = {}) =>
    http
      .get("/vendors", { params: params({ q, dish, type, country, city, avoid: list(avoid), hideDeclaring: hideDeclaring ? "true" : undefined, identity, claims, featured: featured ? "true" : undefined, sort, page, limit }) })
      .then(unwrapPage),
  facets: (country) => http.get("/vendors/facets", { params: params({ country }) }).then(unwrap),
  get: (slug, { avoid } = {}) => http.get(`/vendors/${encodeURIComponent(slug)}`, { params: params({ avoid: list(avoid) }) }).then(unwrap),
  feedback: (slug, { page, limit } = {}) => http.get(`/vendors/${encodeURIComponent(slug)}/feedback`, { params: params({ page, limit }) }).then(unwrapPage),
  leaveFeedback: (slug, body) => http.post(`/vendors/${encodeURIComponent(slug)}/feedback`, body).then(unwrap),
  editFeedback: (id, body) => http.put(`/vendors/feedback/${id}`, body).then(unwrap),
  deleteFeedback: (id) => http.delete(`/vendors/feedback/${id}`),
  report: (slug, body) => http.post(`/vendors/${encodeURIComponent(slug)}/reports`, body).then(unwrap),
};

export const vendorDashboardApi = {
  mine: () => http.get("/vendor-dashboard/vendors").then(unwrap),
  register: (body) => http.post("/vendor-dashboard/vendors", body).then(unwrap),
  get: (id) => http.get(`/vendor-dashboard/vendors/${id}`).then(unwrap),
  update: (id, body) => http.patch(`/vendor-dashboard/vendors/${id}`, body).then(unwrap),
  remove: (id) => http.delete(`/vendor-dashboard/vendors/${id}`),
  submit: (id) => http.post(`/vendor-dashboard/vendors/${id}/submit`, { acceptTerms: true }).then(unwrap),
  withdraw: (id) => http.post(`/vendor-dashboard/vendors/${id}/withdraw`).then(unwrap),
  requestIdentity: (id, body) => http.post(`/vendor-dashboard/vendors/${id}/identity`, body).then(unwrap),
  addDish: (id, body) => http.post(`/vendor-dashboard/vendors/${id}/dishes`, body).then(unwrap),
  updateDish: (id, dishId, body) => http.patch(`/vendor-dashboard/vendors/${id}/dishes/${dishId}`, body).then(unwrap),
  removeDish: (id, dishId) => http.delete(`/vendor-dashboard/vendors/${id}/dishes/${dishId}`),
  requestClaimsCheck: (id, dishId) => http.post(`/vendor-dashboard/vendors/${id}/dishes/${dishId}/claims-check`).then(unwrap),
  setDishImage: (id, dishId, file, alt) => http.put(`/vendor-dashboard/vendors/${id}/dishes/${dishId}/image`, imageForm(file, alt)).then(unwrap),
  removeDishImage: (id, dishId) => http.delete(`/vendor-dashboard/vendors/${id}/dishes/${dishId}/image`).then(unwrap),
  addImage: (id, file, alt) => http.post(`/vendor-dashboard/vendors/${id}/images`, imageForm(file, alt)).then(unwrap),
  updateImage: (id, imageId, body) => http.patch(`/vendor-dashboard/vendors/${id}/images/${imageId}`, body).then(unwrap),
  removeImage: (id, imageId) => http.delete(`/vendor-dashboard/vendors/${id}/images/${imageId}`).then(unwrap),
  feedback: (id, { page, limit, awaiting } = {}) => http.get(`/vendor-dashboard/vendors/${id}/feedback`, { params: params({ page, limit, awaiting: awaiting ? "true" : undefined }) }).then(unwrapPage),
  respond: (id, feedbackId, text) => http.put(`/vendor-dashboard/vendors/${id}/feedback/${feedbackId}/response`, { text }).then(unwrap),
  removeResponse: (id, feedbackId) => http.delete(`/vendor-dashboard/vendors/${id}/feedback/${feedbackId}/response`),
};

export const vendorAdminApi = {
  summary: () => http.get("/admin/vendors/summary").then(unwrap),
  list: (filters = {}) => http.get("/admin/vendors", { params: params(filters) }).then(unwrapPage),
  get: (id) => http.get(`/admin/vendors/${id}`).then(unwrap),
  feedback: (id, { page, limit } = {}) => http.get(`/admin/vendors/${id}/feedback`, { params: params({ page, limit }) }).then(unwrapPage),
  listing: (id, body) => http.post(`/admin/vendors/${id}/listing`, body).then(unwrap),
  identity: (id, body) => http.post(`/admin/vendors/${id}/identity`, body).then(unwrap),
  claims: (id, dishId, body) => http.post(`/admin/vendors/${id}/dishes/${dishId}/claims`, body).then(unwrap),
  featured: (id, body) => http.put(`/admin/vendors/${id}/featured`, body).then(unwrap),
  notes: (id, staffNotes) => http.put(`/admin/vendors/${id}/notes`, { staffNotes }).then(unwrap),
  reports: (filters = {}) => http.get("/admin/vendors/reports", { params: params(filters) }).then(unwrapPage),
  updateReport: (id, body) => http.patch(`/admin/vendors/reports/${id}`, body).then(unwrap),
  moderateFeedback: (id, body) => http.post(`/admin/vendors/feedback/${id}/moderation`, body).then(unwrap),
};

export const communityApi = {
  list: (filters = {}) => http.get("/questions", { params: params(filters) }).then(unwrapPage),
  get: (id, { answerSort, page, limit } = {}) => http.get(`/questions/${id}`, { params: params({ answerSort, page, limit }) }).then(unwrapPage),
  ask: (body) => http.post("/questions", body).then(unwrap),
  updateQuestion: (id, body) => http.patch(`/questions/${id}`, body).then(unwrap),
  removeQuestion: (id) => http.delete(`/questions/${id}`),
  save: (id) => http.put(`/questions/${id}/save`).then(unwrap),
  unsave: (id) => http.delete(`/questions/${id}/save`).then(unwrap),
  answer: (questionId, body) => http.post(`/questions/${questionId}/answers`, body).then(unwrap),
  updateAnswer: (id, body) => http.patch(`/answers/${id}`, body).then(unwrap),
  removeAnswer: (id) => http.delete(`/answers/${id}`),
  like: (id) => http.put(`/answers/${id}/like`).then(unwrap),
  unlike: (id) => http.delete(`/answers/${id}/like`).then(unwrap),
  comment: (answerId, body) => http.post(`/answers/${answerId}/comments`, body).then(unwrap),
  updateComment: (id, body) => http.patch(`/comments/${id}`, body).then(unwrap),
  removeComment: (id) => http.delete(`/comments/${id}`),
  report: (body) => http.post("/community/reports", body).then(unwrap),
  myReports: ({ page, limit } = {}) => http.get("/community/reports/mine", { params: params({ page, limit }) }).then(unwrapPage),
  profile: (id) => http.get(`/community/users/${id}`).then(unwrap),
  activity: (id, { type, page, limit } = {}) => http.get(`/community/users/${id}/activity`, { params: params({ type, page, limit }) }).then(unwrapPage),
  screen: (text) => http.post("/community/screen", { text }).then(unwrap),
  // AI requests can take a while.
  aiSuggestion: (questionId) => http.post(`/questions/${questionId}/ai-suggestion`, undefined, { timeout: 120_000 }).then(unwrap),
  shareSuggestion: (questionId, suggestionId) => http.post(`/questions/${questionId}/ai-suggestions/${suggestionId}/share`).then(unwrap),
  explain: (body) => http.post("/community/ai/explain", body, { timeout: 120_000 }).then(unwrap),
  translate: (body) => http.post("/community/ai/translate", body, { timeout: 120_000 }).then(unwrap),
  review: (text) => http.post("/community/ai/review", { text }, { timeout: 120_000 }).then(unwrap),
};

export const notificationsApi = {
  list: ({ unread, page, limit } = {}) => http.get("/notifications", { params: params({ unread, page, limit }) }).then(unwrapPage),
  unreadCount: () => http.get("/notifications/unread-count").then(unwrap),
  markRead: (body) => http.post("/notifications/read", body).then(unwrap),
  remove: (id) => http.delete(`/notifications/${id}`),
  preferences: () => http.get("/notifications/preferences").then(unwrap),
  updatePreferences: (body) => http.put("/notifications/preferences", body).then(unwrap),
};

/** Community moderation (moderation:manage; enforced by the API). */
export const communityAdminApi = {
  summary: () => http.get("/admin/community/summary").then(unwrap),
  queue: (filters = {}) => http.get("/admin/community/queue", { params: params(filters) }).then(unwrapPage),
  post: (type, id) => http.get(`/admin/community/posts/${type}/${id}`).then(unwrap),
  moderate: (type, id, body) => http.post(`/admin/community/posts/${type}/${id}/moderate`, body).then(unwrap),
  edit: (type, id, body) => http.patch(`/admin/community/posts/${type}/${id}`, body).then(unwrap),
  safety: (type, id, body) => http.post(`/admin/community/posts/${type}/${id}/safety`, body).then(unwrap),
  reports: (filters = {}) => http.get("/admin/community/reports", { params: params(filters) }).then(unwrapPage),
  updateReport: (id, body) => http.patch(`/admin/community/reports/${id}`, body).then(unwrap),
  members: (filters = {}) => http.get("/admin/community/members", { params: params(filters) }).then(unwrapPage),
  member: (id) => http.get(`/admin/community/members/${id}`).then(unwrap),
  setStanding: (id, body) => http.put(`/admin/community/members/${id}/standing`, body).then(unwrap),
  log: (filters = {}) => http.get("/admin/community/log", { params: params(filters) }).then(unwrapPage),
};

export const aiApi = {
  status: () => http.get("/ai/status").then(unwrap),
  // AI answers can take a while: allow longer than the default timeout, and let the user cancel.
  analyze: (body, { signal } = {}) => http.post("/ai/analyze", body, { signal, timeout: 120_000 }).then(unwrap),
  feedback: (id, body) => http.post(`/ai/analyses/${id}/feedback`, body).then(unwrap),
  history: ({ page, limit } = {}) => http.get("/ai/history", { params: params({ page, limit }) }).then(unwrapPage),
  historyItem: (id) => http.get(`/ai/history/${id}`).then(unwrap),
  deleteHistoryItem: (id) => http.delete(`/ai/history/${id}`),
  clearHistory: () => http.delete("/ai/history").then(unwrap),
  usage: (days, { from, to } = {}) => http.get("/admin/ai/usage", { params: params({ days, from, to }) }).then(unwrap),
  feedbackList: ({ rating, issue, page, limit } = {}) => http.get("/admin/ai/feedback", { params: params({ rating, issue, page, limit }) }).then(unwrapPage),
};

const enc = encodeURIComponent;
/** Language hub administration (permissions are enforced by the API). */
export const languageAdminApi = {
  list: () => http.get("/admin/languages").then(unwrap),
  get: (code) => http.get(`/admin/languages/${enc(code)}`).then(unwrap),
  create: (body) => http.post("/admin/languages", body).then(unwrap),
  update: (code, body) => http.put(`/admin/languages/${enc(code)}`, body).then(unwrap),
  createDialect: (code, body) => http.post(`/admin/languages/${enc(code)}/dialects`, body).then(unwrap),
  updateDialect: (id, body) => http.put(`/admin/languages/dialects/${id}`, body).then(unwrap),
  deleteDialect: (id) => http.delete(`/admin/languages/dialects/${id}`),
  setReviewer: (code, userId, body) => http.put(`/admin/languages/${enc(code)}/reviewers/${userId}`, body).then(unwrap),
  removeReviewer: (code, userId) => http.delete(`/admin/languages/${enc(code)}/reviewers/${userId}`).then(unwrap),
  reviewerCandidates: (q) => http.get("/admin/languages/reviewer-candidates", { params: params({ q }) }).then(unwrap),
  phrases: () => http.get("/admin/languages/phrases").then(unwrap),
  createPhrase: (body) => http.post("/admin/languages/phrases", body).then(unwrap),
  updatePhrase: (key, body) => http.put(`/admin/languages/phrases/${enc(key)}`, body).then(unwrap),
  deletePhrase: (key) => http.delete(`/admin/languages/phrases/${enc(key)}`),
  rows: (code, { kind, state, q, page, limit } = {}) => http.get(`/admin/languages/${enc(code)}/translations`, { params: params({ kind, state, q, page, limit }) }).then(unwrapPage),
  createTranslation: (body) => http.post("/admin/languages/translations", body).then(unwrap),
  updateTranslation: (kind, id, body) => http.put(`/admin/languages/translations/${kind}/${id}`, body).then(unwrap),
  review: (kind, id, body) => http.post(`/admin/languages/translations/${kind}/${id}/review`, body).then(unwrap),
  deleteTranslation: (kind, id) => http.delete(`/admin/languages/translations/${kind}/${id}`),
  aiDrafts: (code, keys) => http.post(`/admin/languages/${enc(code)}/ai-drafts`, keys?.length ? { keys } : {}, { timeout: 120_000 }).then(unwrap),
};
