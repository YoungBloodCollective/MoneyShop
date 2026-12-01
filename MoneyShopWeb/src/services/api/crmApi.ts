import { apiClient } from './apiClient';
import type {
  AdminDashboardResult, NetworkMonthSummary,
  CrmDashboardSummary, CrmClientListItem, CrmClientDetail,
  CrmFileListItem, StatusTransitions, CrmIncomeInput, CrmIncomeSnapshot,
  CrmClientWork, CrmTaskItem, CrmBankFileItem, CrmBankFileInput, CrmWorkBoard,
  ClientDocumentInfo, BankCatalogItem, BankCatalogInput, BrokerCommissionItem, BankStatsResult, BrokerTargetsResult,
} from '@/types/crm.types';

/** The broker's secret calendar subscription link (https and webcal forms). */
export interface CalendarFeedLink { url: string; webcalUrl: string }

export const crmApi = {
  async getCalendarFeed(): Promise<CalendarFeedLink> {
    const { data } = await apiClient.get<CalendarFeedLink>('/crm/calendar-feed');
    return data;
  },
  async getDashboard(): Promise<CrmDashboardSummary> {
    const { data } = await apiClient.get<CrmDashboardSummary>('/crm/dashboard');
    return data;
  },
  async getClients(): Promise<CrmClientListItem[]> {
    const { data } = await apiClient.get<CrmClientListItem[]>('/crm/clients');
    return data;
  },
  async getClient(userId: number): Promise<CrmClientDetail> {
    const { data } = await apiClient.get<CrmClientDetail>(`/crm/clients/${userId}`);
    return data;
  },
  async getFiles(): Promise<CrmFileListItem[]> {
    const { data } = await apiClient.get<CrmFileListItem[]>('/crm/files');
    return data;
  },
  async getStatusTransitions(): Promise<StatusTransitions> {
    const { data } = await apiClient.get<StatusTransitions>('/crm/status-transitions');
    return data;
  },
  async uploadAnaf(userId: number, file: File): Promise<void> {
    const fd = new FormData();
    fd.append('file', file);
    await apiClient.post(`/crm/clients/${userId}/anaf`, fd);
  },
  /** Broker uploads the client's Biroul de Credit report (PDF); it is parsed on upload. */
  async uploadBcReport(userId: number, file: File): Promise<{ ficoScore?: number | null; parseWarnings: string[] }> {
    const fd = new FormData();
    fd.append('file', file);
    const { data } = await apiClient.post(`/crm/clients/${userId}/bc-report`, fd);
    return data;
  },
  /** Income for the last 3 months, read off the client's ANAF document. */
  async saveIncome(userId: number, input: CrmIncomeInput): Promise<CrmIncomeSnapshot> {
    const { data } = await apiClient.put<CrmIncomeSnapshot>(`/crm/clients/${userId}/income`, input);
    return data;
  },
  async getAnafBlob(userId: number): Promise<Blob> {
    const { data } = await apiClient.get(`/crm/clients/${userId}/anaf`, { responseType: 'blob' });
    return data as Blob;
  },
  async bcReportPdfBlob(userId: number, reportId: number): Promise<Blob> {
    const { data } = await apiClient.get(`/crm/clients/${userId}/bc-report/${reportId}/pdf`, { responseType: 'blob' });
    return data as Blob;
  },
  // ── Broker follow-up on a client: tasks, bank files, labels ──
  async getClientWork(userId: number): Promise<CrmClientWork> {
    const { data } = await apiClient.get<CrmClientWork>(`/crm/clients/${userId}/work`);
    return data;
  },
  async getWorkBoard(): Promise<CrmWorkBoard> {
    const { data } = await apiClient.get<CrmWorkBoard>('/crm/work-board');
    return data;
  },
  async addTask(userId: number, title: string, dueAt: string): Promise<CrmTaskItem> {
    const { data } = await apiClient.post<CrmTaskItem>(`/crm/clients/${userId}/tasks`, { title, dueAt });
    return data;
  },
  async setTaskDone(taskId: number, done: boolean): Promise<CrmTaskItem> {
    const { data } = await apiClient.put<CrmTaskItem>(`/crm/tasks/${taskId}/done`, { done });
    return data;
  },
  async deleteTask(taskId: number): Promise<void> {
    await apiClient.delete(`/crm/tasks/${taskId}`);
  },
  async addBankFile(userId: number, input: CrmBankFileInput): Promise<CrmBankFileItem> {
    const { data } = await apiClient.post<CrmBankFileItem>(`/crm/clients/${userId}/bank-files`, input);
    return data;
  },
  async updateBankFile(id: number, input: CrmBankFileInput): Promise<CrmBankFileItem> {
    const { data } = await apiClient.put<CrmBankFileItem>(`/crm/bank-files/${id}`, input);
    return data;
  },
  async deleteBankFile(id: number): Promise<void> {
    await apiClient.delete(`/crm/bank-files/${id}`);
  },
  // ── Bank catalog, commissions and monthly bank numbers ──
  async getBanks(): Promise<BankCatalogItem[]> {
    const { data } = await apiClient.get<BankCatalogItem[]>('/crm/banks');
    return data;
  },
  async getAllBanks(): Promise<BankCatalogItem[]> {
    const { data } = await apiClient.get<BankCatalogItem[]>('/crm/banks/all');
    return data;
  },
  async createBank(input: BankCatalogInput): Promise<BankCatalogItem> {
    const { data } = await apiClient.post<BankCatalogItem>('/crm/banks', input);
    return data;
  },
  async updateBank(id: number, input: BankCatalogInput): Promise<BankCatalogItem> {
    const { data } = await apiClient.put<BankCatalogItem>(`/crm/banks/${id}`, input);
    return data;
  },
  async getMyCommissions(): Promise<BrokerCommissionItem[]> {
    const { data } = await apiClient.get<BrokerCommissionItem[]>('/crm/commissions/mine');
    return data;
  },
  async setMyCommission(bankId: number, creditType: 'NP' | 'IP', percent: number | null): Promise<BrokerCommissionItem> {
    const { data } = await apiClient.put<BrokerCommissionItem>(`/crm/commissions/mine/${bankId}`, { percent, creditType });
    return data;
  },
  async getAdminDashboard(month: string, months = 12): Promise<AdminDashboardResult> {
    const [year, mon] = month.split('-').map(Number);
    const { data } = await apiClient.get<AdminDashboardResult>('/crm/admin-dashboard', { params: { months, year, month: mon } });
    return data;
  },
  async getNetwork(month: string): Promise<NetworkMonthSummary> {
    const [year, mon] = month.split('-').map(Number);
    const { data } = await apiClient.get<NetworkMonthSummary>('/crm/network', { params: { year, month: mon } });
    return data;
  },
  async getMyTargets(): Promise<BrokerTargetsResult> {
    const { data } = await apiClient.get<BrokerTargetsResult>('/crm/targets');
    return data;
  },
  async getBankStats(month: string): Promise<BankStatsResult> {
    const { data } = await apiClient.get<BankStatsResult>('/crm/bank-stats', { params: { month } });
    return data;
  },
  async setTags(userId: number, tags: string[]): Promise<string[]> {
    const { data } = await apiClient.put<string[]>(`/crm/clients/${userId}/tags`, { tags });
    return data;
  },
  // ── Client folder: documents the broker files by folder ──
  async listDocuments(userId: number): Promise<ClientDocumentInfo[]> {
    const { data } = await apiClient.get<ClientDocumentInfo[]>(`/crm/clients/${userId}/documents`);
    return data;
  },
  /** `name` is the bank for BANCA and the folder's name for PROPRIU. */
  async uploadDocument(userId: number, file: File, folder: string, name?: string): Promise<ClientDocumentInfo> {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', folder);
    if (name) fd.append(folder === 'PROPRIU' ? 'folderName' : 'bankName', name);
    const { data } = await apiClient.post<ClientDocumentInfo>(`/crm/clients/${userId}/documents`, fd);
    return data;
  },
  async documentBlob(documentId: number): Promise<Blob> {
    const { data } = await apiClient.get(`/crm/documents/${documentId}`, { responseType: 'blob' });
    return data as Blob;
  },
  /** Renames the broker's own upload; the extension is kept. */
  async renameDocument(documentId: number, fileName: string): Promise<ClientDocumentInfo> {
    const { data } = await apiClient.put<ClientDocumentInfo>(`/crm/documents/${documentId}/name`, { fileName });
    return data;
  },
  async deleteDocument(documentId: number): Promise<void> {
    await apiClient.delete(`/crm/documents/${documentId}`);
  },
};
