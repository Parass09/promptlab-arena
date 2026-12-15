import type {
  ApiErrorResponse,
  ApiKeyDTO,
  CreateApiKeyInput,
  CreateDatasetInput,
  CreateEvaluatorInput,
  CreateProjectInput,
  CreatePromptInput,
  CreatePromptVersionInput,
  CreateRunInput,
  DatasetDTO,
  EmbeddingTestResultDTO,
  EvaluatorConfigDTO,
  GenerateCasesInput,
  GroupedResultDTO,
  HeatmapMatrixDTO,
  ImportDatasetCasesInput,
  JudgeTestResultDTO,
  LoginInput,
  PlaygroundResultDTO,
  PlaygroundRunInput,
  ProjectAnalyticsDTO,
  ProjectDTO,
  PromptDTO,
  ProviderStatusDTO,
  ResultDTO,
  RunComparisonDTO,
  RunDTO,
  SignupInput,
  TestCaseInput,
  TestEmbeddingInput,
  TestJudgeInput,
  UpdateEvaluatorInput,
  UpdateProjectInput,
  UpdateTestCaseInput,
  UserDTO,
} from '@promptlab/shared';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let payload: ApiErrorResponse | null = null;
    try {
      payload = (await res.json()) as ApiErrorResponse;
    } catch {
      // ignore non-json
    }
    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `Request failed (${res.status})`,
      payload?.error?.details,
    );
  }

  return (await res.json()) as T;
}

export const api = {
  health: () =>
    request<{ status: string; dbMode: 'mongodb' | 'in-memory'; version: string }>('/health'),

  providers: {
    list: () => request<{ providers: ProviderStatusDTO[] }>('/providers'),
  },

  auth: {
    me: () => request<{ user: UserDTO }>('/auth/me'),
    signup: (body: SignupInput) =>
      request<{ user: UserDTO }>('/auth/signup', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    login: (body: LoginInput) =>
      request<{ user: UserDTO }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    logout: () =>
      request<{ ok: boolean }>('/auth/logout', {
        method: 'POST',
      }),
  },

  projects: {
    list: () => request<{ projects: ProjectDTO[] }>('/projects'),
    get: (id: string) => request<{ project: ProjectDTO }>(`/projects/${id}`),
    create: (body: CreateProjectInput) =>
      request<{ project: ProjectDTO }>('/projects', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (id: string, body: UpdateProjectInput) =>
      request<{ project: ProjectDTO }>(`/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      request<{ ok: boolean; id: string }>(`/projects/${id}`, {
        method: 'DELETE',
      }),
  },

  prompts: {
    list: (projectId: string) => request<{ prompts: PromptDTO[] }>(`/projects/${projectId}/prompts`),
    create: (projectId: string, body: CreatePromptInput) =>
      request<{ prompt: PromptDTO }>(`/projects/${projectId}/prompts`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    commitVersion: (projectId: string, promptId: string, body: CreatePromptVersionInput) =>
      request<{ prompt: PromptDTO }>(`/projects/${projectId}/prompts/${promptId}/versions`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    playground: (projectId: string, promptId: string, body: PlaygroundRunInput) =>
      request<{ result: PlaygroundResultDTO }>(
        `/projects/${projectId}/prompts/${promptId}/playground`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      ),
    remove: (projectId: string, promptId: string) =>
      request<{ ok: boolean; id: string }>(`/projects/${projectId}/prompts/${promptId}`, {
        method: 'DELETE',
      }),
  },

  datasets: {
    list: (projectId: string) =>
      request<{ datasets: DatasetDTO[] }>(`/projects/${projectId}/datasets`),
    create: (projectId: string, body: CreateDatasetInput) =>
      request<{ dataset: DatasetDTO }>(`/projects/${projectId}/datasets`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    remove: (projectId: string, datasetId: string) =>
      request<{ ok: boolean; id: string }>(`/projects/${projectId}/datasets/${datasetId}`, {
        method: 'DELETE',
      }),
    addCase: (projectId: string, datasetId: string, body: TestCaseInput) =>
      request<{ dataset: DatasetDTO }>(
        `/projects/${projectId}/datasets/${datasetId}/test-cases`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      ),
    updateCase: (
      projectId: string,
      datasetId: string,
      caseId: string,
      body: UpdateTestCaseInput,
    ) =>
      request<{ dataset: DatasetDTO }>(
        `/projects/${projectId}/datasets/${datasetId}/test-cases/${caseId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
        },
      ),
    removeCase: (projectId: string, datasetId: string, caseId: string) =>
      request<{ dataset: DatasetDTO }>(
        `/projects/${projectId}/datasets/${datasetId}/test-cases/${caseId}`,
        {
          method: 'DELETE',
        },
      ),
    importCases: (projectId: string, datasetId: string, body: ImportDatasetCasesInput) =>
      request<{ importedCount: number; dataset: DatasetDTO }>(
        `/projects/${projectId}/datasets/${datasetId}/import`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      ),
    generateCases: (projectId: string, datasetId: string, body: GenerateCasesInput) =>
      request<{ generatedCount: number; usedMock: boolean; dataset: DatasetDTO }>(
        `/projects/${projectId}/datasets/${datasetId}/generate`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      ),
  },

  evaluators: {
    list: (projectId: string) =>
      request<{ evaluators: EvaluatorConfigDTO[] }>(`/projects/${projectId}/evaluators`),
    create: (projectId: string, body: CreateEvaluatorInput) =>
      request<{ evaluator: EvaluatorConfigDTO }>(`/projects/${projectId}/evaluators`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (projectId: string, evaluatorId: string, body: UpdateEvaluatorInput) =>
      request<{ evaluator: EvaluatorConfigDTO }>(
        `/projects/${projectId}/evaluators/${evaluatorId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
        },
      ),
    remove: (projectId: string, evaluatorId: string) =>
      request<{ ok: boolean; id: string }>(`/projects/${projectId}/evaluators/${evaluatorId}`, {
        method: 'DELETE',
      }),
    testJudge: (projectId: string, body: TestJudgeInput) =>
      request<{ verdict: JudgeTestResultDTO }>(
        `/projects/${projectId}/evaluators/test-judge`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      ),
    testEmbedding: (projectId: string, body: TestEmbeddingInput) =>
      request<{ result: EmbeddingTestResultDTO }>(
        `/projects/${projectId}/evaluators/test-embedding`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      ),
  },

  runs: {
    list: (projectId: string) => request<{ runs: RunDTO[] }>(`/projects/${projectId}/runs`),
    get: (projectId: string, runId: string) =>
      request<{ run: RunDTO }>(`/projects/${projectId}/runs/${runId}`),
    create: (projectId: string, body: CreateRunInput) =>
      request<{ run: RunDTO }>(`/projects/${projectId}/runs`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    cancel: (projectId: string, runId: string) =>
      request<{ run: RunDTO }>(`/projects/${projectId}/runs/${runId}/cancel`, {
        method: 'POST',
      }),
    compare: (projectId: string, runA: string, runB: string) =>
      request<{ comparison: RunComparisonDTO }>(
        `/projects/${projectId}/runs/compare?runA=${encodeURIComponent(runA)}&runB=${encodeURIComponent(runB)}`,
      ),
    matrix: (projectId: string) =>
      request<{ matrix: HeatmapMatrixDTO }>(`/projects/${projectId}/runs/matrix`),
    results: (
      projectId: string,
      runId: string,
      params?: { model?: string; passed?: string; grouped?: boolean; page?: number; limit?: number },
    ) => {
      const qs = new URLSearchParams();
      if (params?.model) qs.set('model', params.model);
      if (params?.passed) qs.set('passed', params.passed);
      if (params?.grouped) qs.set('grouped', 'true');
      if (params?.page) qs.set('page', String(params.page));
      if (params?.limit) qs.set('limit', String(params.limit));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<{
        results: ResultDTO[];
        grouped?: GroupedResultDTO[];
        pagination: { page: number; limit: number; total: number; pages: number };
      }>(`/projects/${projectId}/runs/${runId}/results${suffix}`);
    },
    feedback: (
      projectId: string,
      runId: string,
      resultId: string,
      feedback: 'up' | 'down' | null,
    ) =>
      request<{
        result: ResultDTO;
        humanAgreement: { totalVotes: number; alignedVotes: number; agreementPct: number | null };
      }>(`/projects/${projectId}/runs/${runId}/results/${resultId}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback }),
      }),
  },

  apiKeys: {
    list: (projectId: string) =>
      request<{ apiKeys: ApiKeyDTO[] }>(`/projects/${projectId}/api-keys`),
    create: (projectId: string, body: CreateApiKeyInput) =>
      request<{ apiKey: ApiKeyDTO; rawKey: string }>(`/projects/${projectId}/api-keys`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    remove: (projectId: string, keyId: string) =>
      request<{ ok: boolean; id: string }>(`/projects/${projectId}/api-keys/${keyId}`, {
        method: 'DELETE',
      }),
  },

  analytics: {
    get: (projectId: string) =>
      request<{ analytics: ProjectAnalyticsDTO }>(`/projects/${projectId}/analytics`),
  },
};
