import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { DEFAULT_BRAND } from '../js/defaults.js';
import {
  deleteFilament,
  deleteQuote,
  deletePrinter,
  fetchMembership,
  fetchWorkspace,
  patchQuote,
  saveBrand,
  saveFilament,
  saveQuote,
  savePrinter,
  saveServiceOption,
  deleteServiceOption,
} from '../lib/data.js';
import { fetchPublicQuoteRequests } from '../lib/services.js';
import { applyAccentTheme } from '../lib/theme.js';

const AppContext = createContext(null);

function emptyWorkspace() {
  return {
    brand: { ...DEFAULT_BRAND },
    filaments: [],
    printers: [],
    quotes: [],
    items: [],
    serviceOptions: [],
  };
}

const EMPTY_RATES = {
  loading: false,
  fetchedAt: '',
  error: '',
  eur_bcv: null,
  usd_bcv: null,
  usd_binance: null,
  warnings: [],
};

export function AppProvider({ children }) {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [access, setAccess] = useState('checking');
  const [member, setMember] = useState(null);
  const [workspace, setWorkspace] = useState(emptyWorkspace);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [publicRequests, setPublicRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [liveRates, setLiveRates] = useState(EMPTY_RATES);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);
  const toastTimers = useRef(new Map());
  const workspaceRef = useRef(workspace);
  const ratesBusyRef = useRef(false);

  workspaceRef.current = workspace;

  useEffect(() => {
    applyAccentTheme(workspace.brand?.accentId);
  }, [workspace.brand?.accentId]);

  useEffect(
    () => () => {
      for (const timer of toastTimers.current.values()) clearTimeout(timer);
      toastTimers.current.clear();
    },
    []
  );

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer) clearTimeout(timer);
    toastTimers.current.delete(id);
  }, []);

  const pushToast = useCallback(
    (message, tone = 'success') => {
      const id = ++toastId.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      const timer = setTimeout(() => dismissToast(id), tone === 'error' ? 5200 : 3200);
      toastTimers.current.set(id, timer);
    },
    [dismissToast]
  );

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session || null);
      setAuthLoading(false);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
      setAuthLoading(false);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const refreshRates = useCallback(
    async ({ applyActive = true, notify = false, brandOverride = null } = {}) => {
      if (ratesBusyRef.current) return null;
      ratesBusyRef.current = true;
      setLiveRates((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const res = await fetch('/api/rates');
        const data = await res.json();
        if (!data?.ok) throw new Error(data?.message || 'No se pudieron consultar las tasas.');
        const next = {
          loading: false,
          fetchedAt: data.fetchedAt || new Date().toISOString(),
          error: '',
          eur_bcv: data.eur_bcv || null,
          usd_bcv: data.usd_bcv || null,
          usd_binance: data.usd_binance || null,
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
        };
        setLiveRates(next);

        const brandFor = brandOverride || workspaceRef.current.brand;
        const source = brandFor?.vesSource;
        if (applyActive && source && source !== 'manual' && next[source]) {
          const entry = next[source];
          const rate = Number(entry.rate);
          if (Number.isFinite(rate) && rate > 0) {
            const updated = {
              ...brandFor,
              vesRate: rate,
              vesRateUpdatedAt: entry.updatedAt || next.fetchedAt,
            };
            setWorkspace((prev) => ({ ...prev, brand: updated }));
            try {
              await saveBrand(updated);
            } catch (err) {
              pushToast(err.message || 'No se pudo guardar la tasa actualizada.', 'error');
            }
          }
        }
        if (notify) {
          const parts = [];
          if (next.eur_bcv) parts.push(`Euro BCV ${Number(next.eur_bcv.rate).toFixed(2)}`);
          if (next.usd_bcv) parts.push(`Dólar BCV ${Number(next.usd_bcv.rate).toFixed(2)}`);
          if (next.usd_binance) parts.push(`Dólar Binance ${Number(next.usd_binance.rate).toFixed(2)}`);
          pushToast(
            parts.length ? `Tasas actualizadas: ${parts.join(' · ')}` : 'Tasas actualizadas',
            'success'
          );
        }
        return data;
      } catch (err) {
        const message = err?.message || 'Sin conexión para actualizar las tasas.';
        setLiveRates((prev) => ({ ...prev, loading: false, error: message }));
        if (notify) pushToast(message, 'error');
        return null;
      } finally {
        ratesBusyRef.current = false;
      }
    },
    [pushToast]
  );

  const refreshRequests = useCallback(
    async ({ silent = false, notify = false } = {}) => {
      if (!silent) setRequestsLoading(true);
      setRequestsError('');
      try {
        const list = await fetchPublicQuoteRequests();
        setPublicRequests(list);
        if (notify) pushToast('Solicitudes actualizadas');
        return list;
      } catch (err) {
        const message = err?.message || 'No se pudieron cargar las solicitudes.';
        setRequestsError(message);
        if (notify) pushToast(message, 'error');
        return null;
      } finally {
        if (!silent) setRequestsLoading(false);
      }
    },
    [pushToast]
  );

  const loadWorkspaceForUser = useCallback(
    async (user) => {
      setAccess('checking');
      setDataError('');
      setDataLoading(true);
      try {
        const membership = await fetchMembership(user.email);
        if (!membership) {
          setMember(null);
          setAccess('denied');
          return;
        }
        setMember(membership);
        const ws = await fetchWorkspace();
        setWorkspace(ws);
        setAccess('ok');
        if (ws.brand?.vesSource && ws.brand.vesSource !== 'manual') {
          refreshRates({ applyActive: true, brandOverride: ws.brand });
        }
      } catch (err) {
        setDataError(err?.message || 'No se pudieron cargar los datos.');
        setAccess('error');
      } finally {
        setDataLoading(false);
      }
    },
    [refreshRates]
  );

  useEffect(() => {
    const user = session?.user;
    if (!user) {
      setAccess('checking');
      setMember(null);
      setWorkspace(emptyWorkspace());
      setDataError('');
      setDataLoading(false);
      setLiveRates(EMPTY_RATES);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      if (cancelled) return;
      await loadWorkspaceForUser(user);
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, loadWorkspaceForUser]);

  useEffect(() => {
    if (access !== 'ok') {
      setPublicRequests([]);
      setRequestsError('');
      return;
    }
    refreshRequests();
  }, [access, refreshRequests]);

  const refreshWorkspace = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setDataLoading(true);
        setDataError('');
      }
      try {
        const ws = await fetchWorkspace();
        setWorkspace(ws);
        setAccess('ok');
        setDataError('');
      } catch (err) {
        if (!silent) {
          setDataError(err?.message || 'No se pudieron cargar los datos.');
          setAccess('error');
        }
        throw err;
      } finally {
        if (!silent) setDataLoading(false);
      }
    },
    []
  );

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(email || '').trim().toLowerCase(),
      password,
    });
    if (error) throw error;
    return data;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setMember(null);
    setAccess('checking');
    setWorkspace(emptyWorkspace());
    setLiveRates(EMPTY_RATES);
  }, []);

  const updateBrand = useCallback(
    async (nextBrand) => {
      const merged = { ...DEFAULT_BRAND, ...nextBrand };
      const saved = await saveBrand(merged);
      setWorkspace((prev) => ({ ...prev, brand: saved }));
      return saved;
    },
    []
  );

  const createOrUpdateQuote = useCallback(
    async (quote, items, { isNew = false } = {}) => {
      const saved = await saveQuote(quote, items, { isNew });
      const ws = await fetchWorkspace();
      setWorkspace(ws);
      return saved;
    },
    []
  );

  const quickUpdateQuote = useCallback(async (id, patch) => {
    const saved = await patchQuote(id, patch);
    setWorkspace((prev) => ({
      ...prev,
      quotes: prev.quotes.map((quote) =>
        quote.id === id ? { ...quote, ...saved, items: quote.items } : quote
      ),
    }));
    return saved;
  }, []);

  const removeQuote = useCallback(async (id) => {
    await deleteQuote(id);
    setWorkspace((prev) => ({ ...prev, quotes: prev.quotes.filter((quote) => quote.id !== id) }));
  }, []);

  const upsertFilament = useCallback(
    async (filament) => {
      const saved = await saveFilament(filament);
      await refreshWorkspace({ silent: true });
      return saved;
    },
    [refreshWorkspace]
  );

  const removeFilament = useCallback(
    async (id) => {
      await deleteFilament(id);
      await refreshWorkspace({ silent: true });
    },
    [refreshWorkspace]
  );

  const upsertPrinter = useCallback(
    async (printer) => {
      const saved = await savePrinter(printer);
      await refreshWorkspace({ silent: true });
      return saved;
    },
    [refreshWorkspace]
  );

  const removePrinter = useCallback(
    async (id) => {
      await deletePrinter(id);
      await refreshWorkspace({ silent: true });
    },
    [refreshWorkspace]
  );

  const upsertServiceOption = useCallback(
    async (option) => {
      const saved = await saveServiceOption(option);
      await refreshWorkspace({ silent: true });
      return saved;
    },
    [refreshWorkspace]
  );

  const removeServiceOption = useCallback(
    async (id) => {
      await deleteServiceOption(id);
      await refreshWorkspace({ silent: true });
    },
    [refreshWorkspace]
  );

  const orders = useMemo(
    () => workspace.quotes.filter((quote) => quote.quoteStatus === 'aprobada'),
    [workspace.quotes]
  );

  const value = useMemo(
    () => ({
      session,
      user: session?.user || null,
      authLoading,
      access,
      member,
      dataLoading,
      dataError,
      workspace,
      brand: workspace.brand,
      quotes: workspace.quotes,
      orders,
      filaments: workspace.filaments,
      printers: workspace.printers,
      serviceOptions: workspace.serviceOptions,
      publicRequests,
      requestsLoading,
      requestsError,
      liveRates,
      toasts,
      pushToast,
      dismissToast,
      signIn,
      signOut,
      refreshWorkspace,
      refreshRequests,
      refreshRates,
      updateBrand,
      createOrUpdateQuote,
      quickUpdateQuote,
      removeQuote,
      upsertFilament,
      removeFilament,
      upsertPrinter,
      removePrinter,
      upsertServiceOption,
      removeServiceOption,
    }),
    [
      session,
      authLoading,
      access,
      member,
      dataLoading,
      dataError,
      workspace,
      publicRequests,
      requestsLoading,
      requestsError,
      orders,
      liveRates,
      toasts,
      pushToast,
      dismissToast,
      signIn,
      signOut,
      refreshWorkspace,
      refreshRequests,
      refreshRates,
      updateBrand,
      createOrUpdateQuote,
      quickUpdateQuote,
      removeQuote,
      upsertFilament,
      removeFilament,
      upsertPrinter,
      removePrinter,
      upsertServiceOption,
      removeServiceOption,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp debe usarse dentro de AppProvider');
  return ctx;
}
