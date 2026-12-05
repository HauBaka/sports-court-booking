import api from "./api";

// 6.1
export const listTeamPosts = (params = {}) => api.get("/team-posts", { params });
// 6.2
export const createTeamPost = (payload) => api.post("/team-posts", payload);
// 6.3
export const applyTeamPost = (postId, message) =>
  api.post(`/team-posts/${postId}/applications`, { message });
// 6.4
export const reviewApplication = (postId, appId, status) =>
  api.patch(`/team-posts/${postId}/applications/${appId}`, { status });
// 6.5
export const listApplications = (postId, params = {}) =>
  api.get(`/team-posts/${postId}/applications`, { params });
