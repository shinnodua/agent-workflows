import { useCallback, useEffect, useRef, useState } from "react";
import type { OfficeSession } from "../../../../types";

export function useOfficeSessionPolling(options: {
	featureKey: string;
	initialDerived: OfficeSession;
	onSessionCleared: () => void;
}) {
	const { featureKey, initialDerived, onSessionCleared } = options;
	const [session, setSession] = useState<OfficeSession>(initialDerived);
	const [confirmClear, setConfirmClear] = useState(false);
	const [isClearing, setIsClearing] = useState(false);
	const [errorBanner, setErrorBanner] = useState<string | null>(null);
	const [cursorIndex, setCursorIndex] = useState<number | null>(null);
	const [isPlaying, setIsPlaying] = useState(false);
	const [speed, setSpeed] = useState<0.5 | 1 | 2 | 5>(1);
	const [hasResolvedInitialFetch, setHasResolvedInitialFetch] = useState(false);

	const etagRef = useRef<string | null>(null);
	const hasAutoStartedForKeyRef = useRef<string | null>(null);
	const initialDerivedRef = useRef(initialDerived);
	initialDerivedRef.current = initialDerived;
	const [isTabVisible, setIsTabVisible] = useState(
		typeof document === "undefined"
			? true
			: document.visibilityState === "visible",
	);

	const isScrubbing = cursorIndex !== null;

	useEffect(() => {
		if (!featureKey) return;
		etagRef.current = null;
		hasAutoStartedForKeyRef.current = null;
		setSession(initialDerivedRef.current);
		setCursorIndex(null);
		setIsPlaying(false);
		setHasResolvedInitialFetch(false);
	}, [featureKey]);

	const fetchSession = useCallback(
		async (signal?: AbortSignal) => {
			try {
				const headers: HeadersInit = {};
				if (etagRef.current) {
					headers["If-None-Match"] = etagRef.current;
				}
				const response = await fetch(
					`/__office-session.json?featureId=${encodeURIComponent(featureKey)}`,
					{ cache: "no-store", headers, signal },
				);
				if (response.status === 304) return;
				if (!response.ok) {
					setErrorBanner("Unable to load live session; showing derived state.");
					return;
				}
				const nextEtag = response.headers.get("ETag");
				if (nextEtag) etagRef.current = nextEtag;
				const data = (await response.json()) as OfficeSession;
				setSession(data);
				setErrorBanner(null);
			} catch (error) {
				if (!signal?.aborted) {
					setErrorBanner("Connection interrupted; showing last known state.");
					console.warn("Office session fetch error:", error);
				}
			} finally {
				if (!signal?.aborted) {
					setHasResolvedInitialFetch(true);
				}
			}
		},
		[featureKey],
	);

	useEffect(() => {
		function handleVisibility() {
			const visible = document.visibilityState === "visible";
			setIsTabVisible(visible);
			if (visible && session.mode !== "replay" && !isScrubbing) {
				fetchSession();
			}
		}
		document.addEventListener("visibilitychange", handleVisibility);
		return () =>
			document.removeEventListener("visibilitychange", handleVisibility);
	}, [fetchSession, isScrubbing, session.mode]);

	useEffect(() => {
		const controller = new AbortController();
		fetchSession(controller.signal);

		if (session.mode === "replay" || !isTabVisible || isScrubbing) {
			return () => controller.abort();
		}

		const timer = window.setInterval(() => {
			fetchSession(controller.signal);
		}, 1500);

		return () => {
			controller.abort();
			window.clearInterval(timer);
		};
	}, [fetchSession, isScrubbing, isTabVisible, session.mode]);

	useEffect(() => {
		if (!hasResolvedInitialFetch) return;
		if (hasAutoStartedForKeyRef.current === featureKey) return;
		hasAutoStartedForKeyRef.current = featureKey;

		if (session.mode !== "live" && session.events.length > 1) {
			setCursorIndex(0);
			setIsPlaying(true);
		}
	}, [
		featureKey,
		hasResolvedInitialFetch,
		session.events.length,
		session.mode,
	]);

	useEffect(() => {
		if (cursorIndex === null) return;
		if (session.events.length === 0) {
			setCursorIndex(null);
			setIsPlaying(false);
			return;
		}
		if (cursorIndex > session.events.length - 1) {
			setCursorIndex(session.events.length - 1);
		}
	}, [cursorIndex, session.events.length]);

	useEffect(() => {
		if (!isPlaying || session.events.length === 0) return;
		if (cursorIndex !== null && cursorIndex >= session.events.length - 1) {
			setIsPlaying(false);
		}
	}, [cursorIndex, isPlaying, session.events.length]);

	useEffect(() => {
		if (!isPlaying || session.events.length === 0) return;
		const intervalMs = Math.max(250, Math.round(1200 / speed));
		const timer = window.setInterval(() => {
			setCursorIndex((prev) => {
				const current = prev ?? 0;
				if (current >= session.events.length - 1) {
					return current;
				}
				return current + 1;
			});
		}, intervalMs);
		return () => window.clearInterval(timer);
	}, [isPlaying, session.events.length, speed]);

	async function handleConfirmClear() {
		setIsClearing(true);
		try {
			const response = await fetch(
				`/__office-session.json?featureId=${encodeURIComponent(session.featureId)}`,
				{ method: "DELETE" },
			);
			if (!response.ok) {
				setErrorBanner("Failed to clear replay log.");
				return;
			}
			etagRef.current = null;
			setConfirmClear(false);
			setCursorIndex(null);
			setIsPlaying(false);
			await fetchSession();
			onSessionCleared();
		} catch {
			setErrorBanner("Failed to clear replay log.");
		} finally {
			setIsClearing(false);
		}
	}

	return {
		session,
		confirmClear,
		setConfirmClear,
		isClearing,
		errorBanner,
		cursorIndex,
		setCursorIndex,
		isPlaying,
		setIsPlaying,
		speed,
		setSpeed,
		isScrubbing,
		handleConfirmClear,
	};
}
