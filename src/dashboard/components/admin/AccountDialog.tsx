import {type ReactNode, useEffect, useRef} from "react";
import {XIcon} from "@phosphor-icons/react/X";
import {WarningIcon} from "@phosphor-icons/react/Warning";
import {InfoIcon} from "@phosphor-icons/react/Info";
import styles from "./AccountProfile.module.css";

const FOCUSABLE = "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

/** Modal frame for account actions: traps Tab, closes on Escape, restores focus. */
export function AccountDialog({titleId, eyebrow, title, subtitle, size, busy = false, onClose, footer, children}: {
    titleId: string; eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; size?: "large";
    busy?: boolean; onClose: () => void; footer: ReactNode; children: ReactNode;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    const busyRef = useRef(busy);
    useEffect(() => { close.current = onClose; busyRef.current = busy; });
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null;
        const body = ref.current?.querySelector<HTMLElement>(`.${styles.dialogBody} ${FOCUSABLE}`) ?? ref.current?.querySelector<HTMLElement>(FOCUSABLE);
        body?.focus();
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !busyRef.current) { event.preventDefault(); close.current(); return; }
            if (event.key !== "Tab" || !ref.current) return;
            const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
            if (!items.length) return;
            const first = items[0], last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        };
        document.addEventListener("keydown", onKey);
        return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; previous?.focus?.(); };
    }, []);
    return <div className={styles.dialogBackdrop} role="presentation">
        <div ref={ref} className={styles.dialog} data-size={size} role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <header className={styles.dialogHeader}>
                <div>{eyebrow ? <p className={styles.dialogEyebrow}>{eyebrow}</p> : null}<h2 id={titleId}>{title}</h2>{subtitle ? <p className={styles.dialogSubtitle}>{subtitle}</p> : null}</div>
                <button type="button" className={styles.dialogClose} aria-label="Close" disabled={busy} onClick={onClose}><XIcon size={20} aria-hidden="true"/></button>
            </header>
            <div className={styles.dialogBody}>{children}</div>
            <footer className={styles.dialogFooter}>{footer}</footer>
        </div>
    </div>;
}

export function DialogOption({type, name, checked, disabled, onChange, title, detail}: {
    type: "checkbox" | "radio"; name?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void; title: ReactNode; detail?: ReactNode;
}) {
    return <label className={styles.option}><input type={type} name={name} checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)}/><span><b>{title}</b>{detail ? <small>{detail}</small> : null}</span></label>;
}

export function DialogCallout({tone = "warn", children}: {tone?: "warn" | "info"; children: ReactNode}) {
    return <p className={styles.callout} data-tone={tone} role="note">{tone === "warn" ? <WarningIcon size={18} aria-hidden="true"/> : <InfoIcon size={18} aria-hidden="true"/>}<span>{children}</span></p>;
}

export function ReasonField({value, onChange, placeholder, label = "Reason (required, saved to the audit log)"}: {value: string; onChange: (value: string) => void; placeholder: string; label?: string}) {
    return <label className={styles.field}>{label}<textarea required rows={3} maxLength={512} value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)}/></label>;
}
