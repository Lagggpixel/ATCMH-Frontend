"use client";

import {usePathname} from "next/navigation";
import {AirplaneTiltIcon} from "@phosphor-icons/react/AirplaneTilt";
import {ArrowSquareOutIcon} from "@phosphor-icons/react/ArrowSquareOut";
import {ArrowsClockwiseIcon} from "@phosphor-icons/react/ArrowsClockwise";
import {DiscordLogoIcon} from "@phosphor-icons/react/DiscordLogo";
import {LockIcon} from "@phosphor-icons/react/Lock";
import {discordUrl} from "@/src/marketing/SiteHeader";
import {ApiUtils} from "@/src/dashboard/utils/ApiUtils";
import {loginPath} from "@/src/dashboard/utils/AuthSessionUtils";
import type {ComposerBlock} from "./useGroundSchoolChat";
import styles from "./GroundSchoolChatWidget.module.css";

interface Props {
    block: Exclude<ComposerBlock, null>;
    checkingDiscord: boolean;
    onRecheckDiscord: () => void;
}

/** Replaces the composer when the learner can read the thread but not post to it. */
export default function ChatNotice({block, checkingDiscord, onRecheckDiscord}: Props) {
    const pathname = usePathname();

    if (block === "LOCKED") {
        return <div className={styles.notice} role="status">
            <span className={styles.noticeIcon}><LockIcon size={17}/></span>
            <div>
                <strong>Thread closed by staff</strong>
                <p>You can still read everything above.</p>
            </div>
        </div>;
    }

    if (block === "NOT_IN_DISCORD") {
        return <div className={styles.notice} role="status">
            <span className={styles.noticeIcon}><DiscordLogoIcon size={17}/></span>
            <div>
                <strong>Join the ATCMH Discord</strong>
                <p>You need to be in the server to take part in Ground School.</p>
                <div className={styles.noticeActions}>
                    <a href={discordUrl} target="_blank" rel="noopener noreferrer" className={styles.primaryAction}>
                        Join Discord<ArrowSquareOutIcon size={14}/>
                    </a>
                    <button type="button" className={styles.secondaryAction} disabled={checkingDiscord} onClick={onRecheckDiscord}>
                        <ArrowsClockwiseIcon size={14}/>{checkingDiscord ? "Checking…" : "I've joined"}
                    </button>
                </div>
            </div>
        </div>;
    }

    return <div className={styles.notice} role="status">
        <span className={styles.noticeIcon}><AirplaneTiltIcon size={17}/></span>
        <div>
            <strong>Link your Infinite Flight account</strong>
            <p>You need it to send Ground School messages.</p>
            <div className={styles.noticeActions}>
                <a href={loginPath(ApiUtils.apiOrigin, "ifc", pathname || "/ground-school")} className={styles.primaryAction}>Link account</a>
            </div>
        </div>
    </div>;
}
