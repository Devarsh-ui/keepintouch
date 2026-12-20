import { useEffect, useCallback, useRef, useState } from "react";
import { request, errorText, showError } from "../store";
export function useData(url, initial = []) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState("");
  const active = useRef(null);
  const reload = useCallback(() => {
    if (!url) return;
    if (active.current?.url !== url) active.current = { url, loaded: false };
    const state = active.current;
    if (state.pending) {
      state.queued = true;
      return state.pending;
    }
    if (!state.loaded) setLoading(true);
    state.pending = (async () => {
      do {
        state.queued = false;
        try {
          const result = await request("get", url);
          if (active.current !== state) return;
          setData(result);
          setError("");
          state.loaded = true;
        } catch (err) {
          if (active.current === state) setError(errorText(err));
        } finally {
          if (active.current === state) setLoading(false);
        }
      } while (state.queued && active.current === state);
    })().finally(() => {
      state.pending = null;
    });
    return state.pending;
  }, [url]);
  useEffect(() => {
    if (url) reload();
    else {
      active.current = null;
      setLoading(false);
    }
    return () => {
      active.current = null;
    };
  }, [reload, url]);
  return { data, setData, loading, error, reload };
}
export async function action(method, url, data, reload) {
  try {
    const result = await request(method, url, data);
    await reload?.();
    return result;
  } catch (err) {
    showError(err);
    throw err;
  }
}
