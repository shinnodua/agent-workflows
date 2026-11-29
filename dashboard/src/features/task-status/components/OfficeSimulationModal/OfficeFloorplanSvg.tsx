import type { OfficeSession } from "../../../../types";
import styles from "./OfficeFloorplan.module.css";
import { SVG_HEIGHT, SVG_WIDTH } from "./officeLayout";

export type OfficeFloorplanSvgProps = {
	session: OfficeSession;
	anyBreak: boolean;
};

export function OfficeFloorplanSvg(props: OfficeFloorplanSvgProps) {
	const { session, anyBreak } = props;

	return (
		<svg
			aria-hidden="true"
			className={styles.floorSvg}
			viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
		>
			<rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill="#f6f4ee" />
			{/* Workstations */}
			<rect
				x="18"
				y="24"
				width="490"
				height="268"
				rx="10"
				fill="#ffffff"
				stroke="#1c2430"
				strokeWidth="2.5"
			/>
			<text x="32" y="48" fontSize="13" fontWeight="900" fill="#1c2430">
				WORKSTATIONS (DESKS)
			</text>
			{[96, 204, 312, 420].map((dx) => (
				<rect
					key={`d1-${dx}`}
					x={dx - 34}
					y="86"
					width="68"
					height="24"
					rx="4"
					fill="#bfe4ff"
					stroke="#1c2430"
					strokeWidth="2"
				/>
			))}
			{[148, 268, 388].map((dx) => (
				<rect
					key={`d2-${dx}`}
					x={dx - 34}
					y="196"
					width="68"
					height="24"
					rx="4"
					fill="#bfe4ff"
					stroke="#1c2430"
					strokeWidth="2"
				/>
			))}

			{/* Meeting Room */}
			<rect
				x="524"
				y="24"
				width="418"
				height="268"
				rx="10"
				fill="#ffffff"
				stroke="#1c2430"
				strokeWidth="2.5"
			/>
			<text x="540" y="48" fontSize="13" fontWeight="900" fill="#1c2430">
				MEETING ROOM
			</text>
			<rect
				x="546"
				y="58"
				width="374"
				height="30"
				rx="6"
				fill="#fff1a8"
				stroke="#1c2430"
				strokeWidth="2"
			/>
			<text x="558" y="77" fontSize="11" fontWeight="800" fill="#1c2430">
				Whiteboard: {session.meetingTopic ?? "Sprint / Architecture Sync"}
				{session.openQuestionsCount !== undefined
					? ` (${session.openQuestionsCount} open)`
					: ""}
			</text>
			<rect
				x="636"
				y="144"
				width="202"
				height="62"
				rx="24"
				fill="#f6f4ee"
				stroke="#1c2430"
				strokeWidth="2"
			/>

			{/* Wall Kanban TV */}
			<rect x="388" y="6" width="184" height="36" rx="6" fill="#1c2430" />
			<text
				x="480"
				y="22"
				textAnchor="middle"
				fontSize="10"
				fontWeight="800"
				fill="#d8f99d"
			>
				{session.currentStep ?? session.taskStatus}
			</text>
			<text
				x="480"
				y="35"
				textAnchor="middle"
				fontSize="9"
				fontWeight="700"
				fill="#ffffff"
			>
				{session.totalTokens !== undefined
					? `Tokens: ${session.totalTokens.toLocaleString()}`
					: `Status: ${session.taskStatus}`}
			</text>

			{/* Review Bay */}
			<rect
				x="18"
				y="308"
				width="420"
				height="234"
				rx="10"
				fill="#ffffff"
				stroke="#1c2430"
				strokeWidth="2.5"
			/>
			<text x="32" y="332" fontSize="13" fontWeight="900" fill="#1c2430">
				REVIEW BAY (CODE &amp; SECURITY)
			</text>
			<rect
				x="86"
				y="436"
				width="274"
				height="30"
				rx="6"
				fill="#ffd0df"
				stroke="#1c2430"
				strokeWidth="2"
			/>

			{/* Break Lounge / Pantry */}
			<rect
				x="454"
				y="308"
				width="488"
				height="234"
				rx="10"
				fill={anyBreak ? "#fffbeb" : "#ffffff"}
				stroke="#1c2430"
				strokeWidth="2.5"
			/>
			<text x="470" y="332" fontSize="13" fontWeight="900" fill="#1c2430">
				BREAK LOUNGE / PANTRY
			</text>
			<rect
				x="738"
				y="316"
				width="188"
				height="26"
				rx="6"
				fill={anyBreak ? "#fff1a8" : "#f6f4ee"}
				stroke="#1c2430"
				strokeWidth="2"
			/>
			<text
				x="832"
				y="333"
				textAnchor="middle"
				fontSize="10"
				fontWeight="900"
				fill="#1c2430"
			>
				{anyBreak ? "COOLDOWN / BREAK ACTIVE" : "COFFEE & SNACKS"}
			</text>
			<rect
				x="546"
				y="428"
				width="330"
				height="30"
				rx="8"
				fill="#d8f99d"
				stroke="#1c2430"
				strokeWidth="2"
			/>
		</svg>
	);
}
