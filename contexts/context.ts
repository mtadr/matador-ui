import { createContext } from 'react';
import { makeAutoObservable, observableRef } from 'mobx';

type TransactionMode = 'all' | 'live' | 'paper';
// Inclusive ET calendar-day range, as GET /api/transactions?sync=false
// reports it in `sync.pending`.
export type SyncWindow = { start: string; end: string };

class AppStore {
    public accountNumbers: string[] = [];
    public selectedAccountIndex: number | undefined = undefined;
    // "All Accounts" aggregate view (Dashboard/Activity). selectedAccountIndex
    // keeps pointing at the underlying real account while this is on.
    public isAllAccounts: boolean = false;
    public switchAccount: ((target: number | 'all') => Promise<void>) | undefined = undefined;
    public isInitialized: boolean = false; // Lint error private -> public
    public transactions: any[] | null = null;
    public liquidity: any[] | null = null;
    public isLoadingData: boolean = true;
    public syncPending: SyncWindow[] = [];
    // Mounted consumers of the dashboard dataset (hooks/useDashboardData). The
    // layout loads `transactions` / `liquidity` only while there is one.
    // Initialized, so makeAutoObservable makes it observable.
    public dashboardDataConsumers: number = 0;
    public error: string | null = null;
    public transactionMode: TransactionMode = 'paper';

    private _isServerAuthenticated: boolean = false;

    constructor() {
        makeAutoObservable(this, { switchAccount: observableRef });
    }

    setTransactionMode(mode: TransactionMode) {
        this.transactionMode = mode;
    }

    setAccountNumbers(values: string[]) {
        this.accountNumbers = values;
    }

    setSelectedAccountIndex(index: number | undefined) {
        this.selectedAccountIndex = index;
    }

    setIsAllAccounts(value: boolean) {
        this.isAllAccounts = value;
    }

    setSwitchAccount(fn: ((target: number | 'all') => Promise<void>) | undefined) {
        this.switchAccount = fn;
    }

    setTransactions(values: any[] | null) {
        this.transactions = values;
    }

    setLiquidity(values: any[] | null) {
        this.liquidity = values;
    }

    setIsLoadingData(value: boolean) {
        this.isLoadingData = value;
    }

    setSyncPending(values: SyncWindow[]) {
        this.syncPending = values;
    }

    /** Registers a mounted dashboard-data consumer; returns its release. */
    retainDashboardData(): () => void {
        this.dashboardDataConsumers += 1;
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this.releaseDashboardData();
        };
    }

    releaseDashboardData() {
        this.dashboardDataConsumers = Math.max(0, this.dashboardDataConsumers - 1);
    }

    get dashboardDataWanted(): boolean {
        return this.dashboardDataConsumers > 0;
    }

    setError(value: string | null) {
        this.error = value;
    }

    get isLoggedIn() {
        return this._isServerAuthenticated;
    }

    setServerAuthenticated(authenticated: boolean) {
        this._isServerAuthenticated = authenticated;
    }
}

const AppContext = createContext<AppStore>(new AppStore());

export { AppContext, AppStore };
