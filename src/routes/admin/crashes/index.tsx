import { component$, useSignal, useVisibleTask$, $, useComputed$ } from "@builder.io/qwik";
import type { DocumentHead } from "@builder.io/qwik-city";
import { API_BASE } from "~/lib/api";
import { notify } from "~/lib/notify";

export type CrashStatus = "OPEN" | "INVESTIGATING" | "RESOLVED" | "IGNORED";

export interface AppCrashReport {
    id: string;
    appName: string;
    appVersion: string;
    versionCode: number;
    platform: string;
    deviceModel: string;
    osVersion: string;
    userId?: string | null;
    userEmail?: string | null;
    screen?: string | null;
    errorType: string;
    errorMessage: string;
    stackTrace: string;
    breadcrumbs?: string | null;
    source: string;
    status: CrashStatus;
    adminNotes?: string | null;
    createdAt: string;
    updatedAt: string;
}

interface CrashCounts {
    total: number;
    open: number;
    investigating: number;
    resolved: number;
    ignored: number;
}

const parseAsUTC = (dateStr?: string | null) => {
    if (!dateStr) return null;
    const str = (dateStr.endsWith("Z") || dateStr.includes("+") || dateStr.includes("-", 11))
        ? dateStr
        : `${dateStr}Z`;
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
};

const formatDateRelative = (dateStr?: string | null) => {
    const date = parseAsUTC(dateStr);
    if (!date) return "-";
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffSec < 60) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHour < 24) return `${diffHour}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;

    return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    });
};

const formatFullDateIST = (dateStr?: string | null) => {
    const date = parseAsUTC(dateStr);
    if (!date) return "-";
    return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
    });
};

const getStatusBadgeClasses = (status: string) => {
    switch (status) {
        case "OPEN":
            return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30";
        case "INVESTIGATING":
            return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30";
        case "RESOLVED":
            return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30";
        case "IGNORED":
        default:
            return "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30";
    }
};

const getTokenFromCookie = () => {
    if (typeof document === "undefined") return "";
    const value = `; ${document.cookie}`;
    const parts = value.split("; zenthra_auth_token=");
    if (parts.length === 2) return parts.pop()?.split(";").shift() || "";
    return "";
};

export default component$(() => {
    const crashes = useSignal<AppCrashReport[]>([]);
    const counts = useSignal<CrashCounts>({
        total: 0,
        open: 0,
        investigating: 0,
        resolved: 0,
        ignored: 0,
    });
    const isLoading = useSignal(true);
    const isRefreshing = useSignal(false);
    const errorMsg = useSignal("");

    const statusFilter = useSignal<"ALL" | CrashStatus>("ALL");
    const versionFilter = useSignal("ALL");
    const searchQuery = useSignal("");
    const selectedId = useSignal<string | null>(null);

    const editStatus = useSignal<CrashStatus>("OPEN");
    const editNotes = useSignal("");
    const isSaving = useSignal(false);
    const isDeleting = useSignal(false);
    const confirmDelete = useSignal(false);

    const fetchCrashes$ = $(async (silent = false) => {
        if (!silent) isLoading.value = true;
        else isRefreshing.value = true;
        errorMsg.value = "";

        const token = getTokenFromCookie();
        if (!token) {
            isLoading.value = false;
            isRefreshing.value = false;
            errorMsg.value = "Admin session missing. Please sign in again.";
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/api/admin/crashes?limit=300`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = (await res.json()) as {
                ok?: boolean;
                crashes?: AppCrashReport[];
                counts?: CrashCounts;
                error?: string;
            };
            if (!res.ok || !data.ok) {
                throw new Error(data.error || "Failed to fetch crash reports");
            }
            const list = data.crashes || [];
            crashes.value = list;
            if (data.counts) {
                counts.value = data.counts;
            }
            if (list.length > 0 && (!selectedId.value || !list.some((c) => c.id === selectedId.value))) {
                selectedId.value = list[0].id;
                editStatus.value = list[0].status;
                editNotes.value = list[0].adminNotes || "";
            } else if (selectedId.value) {
                const current = list.find((c) => c.id === selectedId.value);
                if (current) {
                    editStatus.value = current.status;
                    editNotes.value = current.adminNotes || "";
                }
            }
        } catch (err: any) {
            errorMsg.value = err?.message || "Failed to load crash reports";
            notify.error(errorMsg.value);
        } finally {
            isLoading.value = false;
            isRefreshing.value = false;
        }
    });

    // eslint-disable-next-line qwik/no-use-visible-task
    useVisibleTask$(() => {
        fetchCrashes$();
    });

    const versions = useComputed$(() => {
        const set = new Set<string>();
        for (const c of crashes.value) {
            if (c.appVersion) set.add(c.appVersion);
        }
        return Array.from(set);
    });

    const filteredCrashes = useComputed$(() => {
        const q = searchQuery.value.trim().toLowerCase();
        return crashes.value.filter((c) => {
            if (statusFilter.value !== "ALL" && c.status !== statusFilter.value) return false;
            if (versionFilter.value !== "ALL" && c.appVersion !== versionFilter.value) return false;
            if (q) {
                const hay = [
                    c.errorType,
                    c.errorMessage,
                    c.deviceModel,
                    c.userEmail || "",
                    c.userId || "",
                    c.screen || "",
                    c.appVersion,
                    c.stackTrace,
                ]
                    .join(" ")
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    });

    const selectedCrash = useComputed$(() => {
        if (!selectedId.value) return null;
        return crashes.value.find((c) => c.id === selectedId.value) || null;
    });

    const selectCrash$ = $((crash: AppCrashReport) => {
        selectedId.value = crash.id;
        editStatus.value = crash.status;
        editNotes.value = crash.adminNotes || "";
        confirmDelete.value = false;
    });

    const handleSaveUpdate$ = $(async () => {
        const current = selectedCrash.value;
        if (!current) return;
        const token = getTokenFromCookie();
        if (!token) return;

        isSaving.value = true;
        try {
            const res = await fetch(`${API_BASE}/api/admin/crashes/${current.id}`, {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    status: editStatus.value,
                    adminNotes: editNotes.value,
                }),
            });
            const data = (await res.json()) as { ok?: boolean; crash?: AppCrashReport; error?: string };
            if (!res.ok || !data.ok || !data.crash) {
                throw new Error(data.error || "Update failed");
            }
            notify.success("Crash report updated");
            await fetchCrashes$(true);
        } catch (err: any) {
            notify.error(err?.message || "Could not update crash report");
        } finally {
            isSaving.value = false;
        }
    });

    const handleDeleteCrash$ = $(async () => {
        const current = selectedCrash.value;
        if (!current) return;
        if (!confirmDelete.value) {
            confirmDelete.value = true;
            return;
        }
        const token = getTokenFromCookie();
        if (!token) return;

        isDeleting.value = true;
        try {
            const res = await fetch(`${API_BASE}/api/admin/crashes/${current.id}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = (await res.json()) as { ok?: boolean; error?: string };
            if (!res.ok || !data.ok) {
                throw new Error(data.error || "Delete failed");
            }
            notify.success("Crash report deleted");
            confirmDelete.value = false;
            selectedId.value = null;
            await fetchCrashes$(true);
        } catch (err: any) {
            notify.error(err?.message || "Could not delete crash report");
        } finally {
            isDeleting.value = false;
        }
    });

    const copyStackTrace$ = $(async (crash: AppCrashReport) => {
        try {
            const text = [
                `${crash.appName} ${crash.appVersion} (${crash.versionCode})`,
                `Device: ${crash.deviceModel} | OS: ${crash.osVersion}`,
                `Screen: ${crash.screen || "unknown"} | Source: ${crash.source}`,
                `Error: ${crash.errorType}: ${crash.errorMessage}`,
                crash.breadcrumbs ? `\nBreadcrumbs:\n${crash.breadcrumbs}` : "",
                `\nStack Trace:\n${crash.stackTrace}`,
            ]
                .filter(Boolean)
                .join("\n");
            await navigator.clipboard.writeText(text);
            notify.success("Crash details copied to clipboard");
        } catch {
            notify.error("Clipboard copy unavailable");
        }
    });

    return (
        <div class="h-full flex flex-col gap-3">
            {/* Header & Stats */}
            <div class="rounded-[7px] bg-white dark:bg-[#12131b] border border-[#c6c5d3] dark:border-[#1e2030] p-4 shadow-sm shrink-0">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div>
                        <h1 class="font-['Syne',sans-serif] text-lg font-bold text-[#1b1b21] dark:text-white tracking-tight">
                            App Crash Reports
                        </h1>
                        <p class="text-[11px] text-[#767683] dark:text-[#94a3b8]">
                            Uncaught crashes and manual bug reports sent directly from After Motion devices
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick$={() => fetchCrashes$(true)}
                        disabled={isRefreshing.value}
                        class="px-3 py-1.5 rounded-[4px] text-xs font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] disabled:opacity-50 cursor-pointer"
                    >
                        {isRefreshing.value ? "Refreshing..." : "Refresh"}
                    </button>
                </div>

                {/* Summary Stat Pills */}
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                    <div class="rounded-[5px] border border-[#e3e3ec] dark:border-[#1e2030] bg-[#f8f9fc] dark:bg-[#0d0e14] px-3 py-2">
                        <div class="text-[10px] font-semibold uppercase tracking-wider text-[#767683] dark:text-[#94a3b8]">Total Reports</div>
                        <div class="text-lg font-bold text-[#1b1b21] dark:text-white">{counts.value.total}</div>
                    </div>
                    <div class="rounded-[5px] border border-rose-500/20 bg-rose-500/5 px-3 py-2">
                        <div class="text-[10px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">Open</div>
                        <div class="text-lg font-bold text-rose-600 dark:text-rose-400">{counts.value.open}</div>
                    </div>
                    <div class="rounded-[5px] border border-amber-500/20 bg-amber-500/5 px-3 py-2">
                        <div class="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">Investigating</div>
                        <div class="text-lg font-bold text-amber-600 dark:text-amber-400">{counts.value.investigating}</div>
                    </div>
                    <div class="rounded-[5px] border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
                        <div class="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Resolved</div>
                        <div class="text-lg font-bold text-emerald-600 dark:text-emerald-400">{counts.value.resolved}</div>
                    </div>
                </div>

                {/* Filters */}
                <div class="flex flex-wrap items-center gap-2">
                    <div class="flex flex-wrap items-center gap-1">
                        {(["ALL", "OPEN", "INVESTIGATING", "RESOLVED", "IGNORED"] as const).map((st) => (
                            <button
                                key={st}
                                type="button"
                                onClick$={() => {
                                    statusFilter.value = st;
                                }}
                                class={[
                                    "px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border transition-colors cursor-pointer",
                                    statusFilter.value === st
                                        ? "bg-[#1b1b21] text-white border-[#1b1b21] dark:bg-white dark:text-[#1b1b21] dark:border-white"
                                        : "bg-white dark:bg-[#1a1b26] text-[#767683] dark:text-[#94a3b8] border-[#c6c5d3] dark:border-[#1e2030] hover:text-[#1b1b21] dark:hover:text-white",
                                ].join(" ")}
                            >
                                {st}
                            </button>
                        ))}
                    </div>

                    <select
                        value={versionFilter.value}
                        onChange$={(e) => {
                            versionFilter.value = (e.target as HTMLSelectElement).value;
                        }}
                        class="px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white"
                    >
                        <option value="ALL">All Versions</option>
                        {versions.value.map((v) => (
                            <option key={v} value={v}>
                                {`v${v}`}
                            </option>
                        ))}
                    </select>

                    <input
                        type="text"
                        value={searchQuery.value}
                        onInput$={(e) => {
                            searchQuery.value = (e.target as HTMLInputElement).value;
                        }}
                        placeholder="Search exception, device, email, stack..."
                        class="flex-1 min-w-[200px] px-3 py-1.5 rounded-[4px] text-xs border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#0d0e14] text-[#1b1b21] dark:text-white placeholder:text-[#767683]"
                    />
                </div>
            </div>

            {/* Error Banner */}
            {errorMsg.value && (
                <div class="rounded-[5px] bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                    {errorMsg.value}
                </div>
            )}

            {/* Master-Detail Split */}
            <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Left List */}
                <div class="lg:col-span-5 rounded-[7px] bg-white dark:bg-[#12131b] border border-[#c6c5d3] dark:border-[#1e2030] shadow-sm flex flex-col min-h-[260px] overflow-hidden">
                    <div class="px-3 py-2 border-b border-[#e3e3ec] dark:border-[#1e2030] text-[11px] font-semibold text-[#767683] dark:text-[#94a3b8] flex items-center justify-between">
                        <span>Reports ({filteredCrashes.value.length})</span>
                        <span>Newest First</span>
                    </div>

                    <div class="flex-1 overflow-y-auto divide-y divide-[#e3e3ec] dark:divide-[#1e2030]">
                        {isLoading.value ? (
                            <div class="p-6 text-center text-xs text-[#767683] dark:text-[#94a3b8]">
                                Loading crash reports...
                            </div>
                        ) : filteredCrashes.value.length === 0 ? (
                            <div class="p-8 text-center text-xs text-[#767683] dark:text-[#94a3b8]">
                                No crash reports match the current filter.
                            </div>
                        ) : (
                            filteredCrashes.value.map((crash) => {
                                const isSelected = selectedId.value === crash.id;
                                return (
                                    <button
                                        key={crash.id}
                                        type="button"
                                        onClick$={() => selectCrash$(crash)}
                                        class={[
                                            "w-full text-left p-3 transition-colors cursor-pointer block",
                                            isSelected
                                                ? "bg-[#4352a5]/10 dark:bg-white/5 border-l-2 border-l-[#4352a5]"
                                                : "hover:bg-[#f8f9fc] dark:hover:bg-white/[0.02]",
                                        ].join(" ")}
                                    >
                                        <div class="flex items-center justify-between gap-2 mb-1">
                                            <span
                                                class={[
                                                    "px-1.5 py-0.5 rounded-[3px] text-[9px] font-bold uppercase tracking-wider border",
                                                    getStatusBadgeClasses(crash.status),
                                                ].join(" ")}
                                            >
                                                {crash.status}
                                            </span>
                                            <span class="text-[10px] text-[#767683] dark:text-[#94a3b8]">
                                                {formatDateRelative(crash.createdAt)}
                                            </span>
                                        </div>
                                        <div class="text-xs font-bold text-[#1b1b21] dark:text-white truncate">
                                            {crash.errorType || "Crash"}
                                        </div>
                                        <div class="text-[11px] text-[#454651] dark:text-[#cbd5e1] line-clamp-2 mt-0.5">
                                            {crash.errorMessage || "No message"}
                                        </div>
                                        <div class="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] text-[#767683] dark:text-[#94a3b8]">
                                            <span>{crash.deviceModel || crash.platform}</span>
                                            <span>•</span>
                                            <span>v{crash.appVersion || "?"}</span>
                                            {crash.source === "manual_bug_report" && (
                                                <>
                                                    <span>•</span>
                                                    <span class="text-[#4352a5] dark:text-[#818cf8] font-semibold">Manual Bug</span>
                                                </>
                                            )}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Right Detail Panel */}
                <div class="lg:col-span-7 rounded-[7px] bg-white dark:bg-[#12131b] border border-[#c6c5d3] dark:border-[#1e2030] shadow-sm flex flex-col min-h-[320px] overflow-hidden">
                    {!selectedCrash.value ? (
                        <div class="flex-1 flex items-center justify-center p-8 text-xs text-[#767683] dark:text-[#94a3b8]">
                            Select a crash report on the left to inspect stack trace and metadata.
                        </div>
                    ) : (
                        <div class="flex-1 overflow-y-auto p-4 space-y-4">
                            {/* Title Bar */}
                            <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#e3e3ec] dark:border-[#1e2030]">
                                <div class="min-w-0 flex-1">
                                    <div class="flex items-center gap-2 mb-1">
                                        <span
                                            class={[
                                                "px-2 py-0.5 rounded-[3px] text-[10px] font-bold uppercase border",
                                                getStatusBadgeClasses(selectedCrash.value.status),
                                            ].join(" ")}
                                        >
                                            {selectedCrash.value.status}
                                        </span>
                                        <span class="text-[11px] text-[#767683] dark:text-[#94a3b8]">
                                            {formatFullDateIST(selectedCrash.value.createdAt)} IST
                                        </span>
                                    </div>
                                    <h2 class="text-sm font-bold text-[#1b1b21] dark:text-white break-all">
                                        {selectedCrash.value.errorType}
                                    </h2>
                                    <p class="text-xs text-[#454651] dark:text-[#cbd5e1] mt-1 break-words">
                                        {selectedCrash.value.errorMessage || "No error message provided"}
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick$={() => selectedCrash.value && copyStackTrace$(selectedCrash.value)}
                                    class="px-2.5 py-1.5 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] cursor-pointer shrink-0"
                                >
                                    Copy Trace
                                </button>
                            </div>

                            {/* Device & User Metadata */}
                            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                                <div class="p-2 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030]">
                                    <div class="text-[10px] text-[#767683] dark:text-[#94a3b8]">App Version</div>
                                    <div class="font-semibold text-[#1b1b21] dark:text-white">
                                        {selectedCrash.value.appVersion} ({selectedCrash.value.versionCode})
                                    </div>
                                </div>
                                <div class="p-2 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030]">
                                    <div class="text-[10px] text-[#767683] dark:text-[#94a3b8]">Device Model</div>
                                    <div class="font-semibold text-[#1b1b21] dark:text-white truncate">
                                        {selectedCrash.value.deviceModel || "Unknown"}
                                    </div>
                                </div>
                                <div class="p-2 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030]">
                                    <div class="text-[10px] text-[#767683] dark:text-[#94a3b8]">OS / Platform</div>
                                    <div class="font-semibold text-[#1b1b21] dark:text-white">
                                        {selectedCrash.value.platform} {selectedCrash.value.osVersion}
                                    </div>
                                </div>
                                <div class="p-2 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030]">
                                    <div class="text-[10px] text-[#767683] dark:text-[#94a3b8]">User</div>
                                    <div class="font-semibold text-[#1b1b21] dark:text-white truncate">
                                        {selectedCrash.value.userEmail || selectedCrash.value.userId || "Guest"}
                                    </div>
                                </div>
                                <div class="p-2 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030]">
                                    <div class="text-[10px] text-[#767683] dark:text-[#94a3b8]">Screen / Context</div>
                                    <div class="font-semibold text-[#1b1b21] dark:text-white truncate">
                                        {selectedCrash.value.screen || "-"}
                                    </div>
                                </div>
                                <div class="p-2 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030]">
                                    <div class="text-[10px] text-[#767683] dark:text-[#94a3b8]">Source</div>
                                    <div class="font-semibold text-[#1b1b21] dark:text-white truncate">
                                        {selectedCrash.value.source}
                                    </div>
                                </div>
                            </div>

                            {/* Breadcrumbs if present */}
                            {selectedCrash.value.breadcrumbs && (
                                <div>
                                    <div class="text-[10px] font-bold uppercase tracking-wider text-[#767683] dark:text-[#94a3b8] mb-1">
                                        Context / Breadcrumbs
                                    </div>
                                    <pre class="p-2.5 rounded-[5px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030] text-[11px] font-mono text-[#1b1b21] dark:text-[#cbd5e1] whitespace-pre-wrap break-words max-h-36 overflow-y-auto">
                                        {selectedCrash.value.breadcrumbs}
                                    </pre>
                                </div>
                            )}

                            {/* Stack Trace */}
                            <div>
                                <div class="text-[10px] font-bold uppercase tracking-wider text-[#767683] dark:text-[#94a3b8] mb-1">
                                    Stack Trace / Report Body
                                </div>
                                <pre class="p-3 rounded-[5px] bg-[#0b0c10] text-[#e2e8f0] border border-[#1e2030] text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
                                    {selectedCrash.value.stackTrace}
                                </pre>
                            </div>

                            {/* Admin Triage Controls */}
                            <div class="p-3 rounded-[6px] bg-[#f8f9fc] dark:bg-[#0d0e14] border border-[#e3e3ec] dark:border-[#1e2030] space-y-2.5">
                                <div class="text-[11px] font-bold text-[#1b1b21] dark:text-white">
                                    Triage &amp; Admin Notes
                                </div>

                                <div class="flex flex-wrap items-center gap-2">
                                    <label class="text-[11px] text-[#767683] dark:text-[#94a3b8]">Status:</label>
                                    <select
                                        value={editStatus.value}
                                        onChange$={(e) => {
                                            editStatus.value = (e.target as HTMLSelectElement).value as CrashStatus;
                                        }}
                                        class="px-2.5 py-1 rounded-[4px] text-xs font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white"
                                    >
                                        <option value="OPEN">OPEN</option>
                                        <option value="INVESTIGATING">INVESTIGATING</option>
                                        <option value="RESOLVED">RESOLVED</option>
                                        <option value="IGNORED">IGNORED</option>
                                    </select>
                                </div>

                                <textarea
                                    rows={3}
                                    value={editNotes.value}
                                    onInput$={(e) => {
                                        editNotes.value = (e.target as HTMLTextAreaElement).value;
                                    }}
                                    placeholder="Add investigation notes or fix commit hash..."
                                    class="w-full p-2.5 rounded-[4px] text-xs border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#12131b] text-[#1b1b21] dark:text-white placeholder:text-[#767683]"
                                />

                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick$={handleDeleteCrash$}
                                        disabled={isDeleting.value}
                                        class="px-3 py-1.5 rounded-[4px] text-xs font-semibold border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                                    >
                                        {isDeleting.value
                                            ? "Deleting..."
                                            : confirmDelete.value
                                            ? "Click again to confirm delete"
                                            : "Delete Report"}
                                    </button>

                                    <button
                                        type="button"
                                        onClick$={handleSaveUpdate$}
                                        disabled={isSaving.value}
                                        class="px-4 py-1.5 rounded-[4px] text-xs font-semibold bg-[#1b1b21] text-white dark:bg-white dark:text-[#1b1b21] hover:opacity-90 cursor-pointer disabled:opacity-50"
                                    >
                                        {isSaving.value ? "Saving..." : "Save Update"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
});

export const head: DocumentHead = {
    title: "Crash Reports — Zenthra Labs Admin",
};
