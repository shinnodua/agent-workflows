import { Button } from "../../../../shared/design-system";
import type {
	Artifact,
	OfficeMessage,
	OfficeMessageContext,
} from "../../../../types";
import styles from "./OfficeSidebar.module.css";

const CONTEXT_LABELS: Record<OfficeMessageContext, string> = {
	meeting: "Meeting",
	review: "Code Review",
	other: "Other updates",
};
const CONTEXT_ORDER: OfficeMessageContext[] = ["meeting", "review", "other"];
const COLLAPSE_AFTER_CHARS = 180;

const ORIGIN_LABELS: Record<OfficeMessage["origin"], string> = {
	source: "From artifact",
	reported: "Reported by agent",
	placeholder: "Placeholder, not real speech",
};

export type OfficeMessageListProps = {
	messages: OfficeMessage[] | undefined;
	artifacts: Artifact[];
	onOpenArtifact: (artifact: Artifact) => void;
};

function MessageText({ message }: { message: OfficeMessage }) {
	const { text } = message;
	if (text.length <= COLLAPSE_AFTER_CHARS) {
		return <p className={styles.messageText}>{text}</p>;
	}
	return (
		<details className={styles.messageText}>
			<summary>{`${text.slice(0, COLLAPSE_AFTER_CHARS).trimEnd()}…`}</summary>
			{text}
		</details>
	);
}

export function OfficeMessageList(props: OfficeMessageListProps) {
	const { messages, artifacts, onOpenArtifact } = props;
	const list = messages ?? [];

	return (
		<section aria-label="Agent communication" className={styles.messageSection}>
			<h4 className={styles.messageHeading}>Communication</h4>
			{list.length === 0 ? (
				<p className={styles.drawerMeta}>
					No communication recorded for this role.
				</p>
			) : (
				CONTEXT_ORDER.map((context) => {
					const group = list.filter((m) => m.context === context);
					if (group.length === 0) return null;
					return (
						<div key={context}>
							<h5 className={styles.messageGroupTitle}>
								{CONTEXT_LABELS[context]}
							</h5>
							<ul className={styles.messageList}>
								{group.map((message) => {
									const source = message.sourcePath
										? artifacts.find(
												(a) => a.relativePath === message.sourcePath,
											)
										: undefined;
									return (
										<li
											key={message.id}
											className={`${styles.messageItem} ${
												message.origin === "placeholder"
													? styles.messagePlaceholder
													: ""
											}`}
										>
											<div className={styles.drawerBadges}>
												<span className={styles.badge}>
													{ORIGIN_LABELS[message.origin]}
												</span>
												{message.timestamp ? (
													<span className={styles.badge}>
														{new Date(message.timestamp).toLocaleTimeString()}
													</span>
												) : null}
												{message.truncated ? (
													<span className={styles.badge}>Truncated</span>
												) : null}
												{message.redacted ? (
													<span
														className={`${styles.badge} ${styles.badgeRedacted}`}
													>
														Sensitive pattern redacted
													</span>
												) : null}
											</div>
											<MessageText message={message} />
											{source ? (
												<Button
													size="sm"
													variant="blue"
													aria-label={`Open ${source.title} (${
														message.origin === "source"
															? "source of this message"
															: "related artifact, not verified"
													})`}
													onClick={() => onOpenArtifact(source)}
												>
													{message.origin === "source"
														? `Open ${source.title}`
														: `Related: ${source.title} (not verified)`}
												</Button>
											) : null}
										</li>
									);
								})}
							</ul>
						</div>
					);
				})
			)}
		</section>
	);
}
