import { useEffect } from "react";

let activeLocks = 0;
let previousBodyOverflow = "";
let previousHtmlOverflow = "";

export function useBodyScrollLock() {
	useEffect(() => {
		if (activeLocks === 0) {
			previousBodyOverflow = document.body.style.overflow;
			previousHtmlOverflow = document.documentElement.style.overflow;
			document.body.style.overflow = "hidden";
			document.documentElement.style.overflow = "hidden";
		}
		activeLocks += 1;

		return () => {
			activeLocks = Math.max(0, activeLocks - 1);
			if (activeLocks === 0) {
				document.body.style.overflow = previousBodyOverflow;
				document.documentElement.style.overflow = previousHtmlOverflow;
			}
		};
	}, []);
}
