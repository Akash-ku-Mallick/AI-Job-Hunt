import { emptySplitApi as api } from "./emptyApi";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    getContributors: build.query<
      GetContributorsApiResponse,
      GetContributorsApiArg
    >({
      query: () => ({ url: `/api/contributors` }),
    }),
    getStats: build.query<GetStatsApiResponse, GetStatsApiArg>({
      query: () => ({ url: `/api/stats` }),
    }),
    submitFeedback: build.mutation<
      SubmitFeedbackApiResponse,
      SubmitFeedbackApiArg
    >({
      query: (queryArg) => ({
        url: `/api/feedback`,
        method: "POST",
        body: queryArg.feedbackRequest,
      }),
    }),
    getHealth: build.query<GetHealthApiResponse, GetHealthApiArg>({
      query: () => ({ url: `/api/health` }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as landingApi };
export type GetContributorsApiResponse =
  /** status 200 List of contributors */ Contributor[];
export type GetContributorsApiArg = void;
export type GetStatsApiResponse = /** status 200 System stats */ StatsResponse;
export type GetStatsApiArg = void;
export type SubmitFeedbackApiResponse =
  /** status 201 Feedback recorded successfully */ FeedbackResponse;
export type SubmitFeedbackApiArg = {
  feedbackRequest: FeedbackRequest;
};
export type GetHealthApiResponse = /** status 200 Healthy */ {
  status?: string;
  timestamp?: string;
};
export type GetHealthApiArg = void;
export type Contributor = {
  id: string;
  name: string;
  role: string;
  avatar: string;
  github: string;
  contributions: string[];
  badges: string[];
  commits?: number;
};
export type StatsResponse = {
  jobsAnalyzed: number;
  tailoredDocuments: number;
  contributorsCount: number;
  starsCount: number;
  successRate: string;
};
export type FeedbackResponse = {
  success: boolean;
  message: string;
  id: string;
};
export type FeedbackRequest = {
  name: string;
  email: string;
  category:
    "general" | "feature_request" | "contributor_inquiry" | "bug_report";
  message: string;
};
export const {
  useGetContributorsQuery,
  useGetStatsQuery,
  useSubmitFeedbackMutation,
  useGetHealthQuery,
} = injectedRtkApi;
