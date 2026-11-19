"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchPublicDepartments, type PublicDepartment } from "./public-departments";

type State = { departments: PublicDepartment[] | null; error: string | null; loading: boolean };

export function usePublicDepartments() {
  const [state, setState] = useState<State>({ departments: null, error: null, loading: true });
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => {
    setState((s) => ({ ...s, error: null, loading: true }));
    setRevision((n) => n + 1);
  }, []);
  useEffect(() => {
    let cancelled = false;
    fetchPublicDepartments().then(
      (departments) => { if (!cancelled) setState({ departments, error: null, loading: false }); },
      (err: unknown) => {
        if (!cancelled) setState({ departments: null, error: err instanceof Error ? err.message : "Chưa tải được danh sách ban.", loading: false });
      },
    );
    return () => { cancelled = true; };
  }, [revision]);
  return { ...state, retry };
}
