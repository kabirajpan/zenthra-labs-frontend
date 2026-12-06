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

const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

const formatReportsContent = (items: AppCrashReport[], fmt: "json" | "csv" | "txt") => {
    if (fmt === "json") {
        return {
            content: JSON.stringify({ exportedAt: new Date().toISOString(), count: items.length, crashes: items }, null, 2),
            mime: "application/json",
            ext: "json",
        };
    }
    if (fmt === "csv") {
        const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const headers = [
            "id", "createdAt", "status", "appName", "appVersion", "versionCode",
            "platform", "osVersion", "deviceModel", "source", "screen",
            "userId", "userEmail", "errorType", "errorMessage", "breadcrumbs", "stackTrace", "adminNotes",
        ];
        const lines = [headers.join(",")];
        for (const c of items) {
            lines.push([
                c.id, c.createdAt, c.status, c.appName, c.appVersion, c.versionCode,
                c.platform, c.osVersion, c.deviceModel, c.source, c.screen || "",
                c.userId || "", c.userEmail || "", c.errorType, c.errorMessage,
                c.breadcrumbs || "", c.stackTrace, c.adminNotes || "",
            ].map(esc).join(","));
        }
        return { content: lines.join("\n"), mime: "text/csv;charset=utf-8", ext: "csv" };
    }
    const blocks = items.map((c, idx) => [
        `=== [${idx + 1}/${items.length}] ${c.id} ===`,
        `Time (IST): ${formatFullDateIST(c.createdAt)} | Status: ${c.status}`,
        `App: ${c.appName} v${c.appVersion} (${c.versionCode}) | Platform: ${c.platform} ${c.osVersion}`,
        `Device: ${c.deviceModel || "Unknown"} | Screen: ${c.screen || "-"} | Source: ${c.source}`,
        `User: ${c.userEmail || c.userId || "Guest"}`,
        `Error: ${c.errorType}: ${c.errorMessage}`,
        c.breadcrumbs ? `Breadcrumbs:\n${c.breadcrumbs}` : "",
        `Stack Trace:\n${c.stackTrace}`,
        c.adminNotes ? `Admin Notes: ${c.adminNotes}` : "",
    ].filter(Boolean).join("\n"));
    return { content: blocks.join("\n\n----------------------------------------\n\n"), mime: "text/plain;charset=utf-8", ext: "txt" };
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
    const platformFilter = useSignal("ALL");
    const sourceFilter = useSignal("ALL");
    const errorTypeFilter = useSignal("ALL");
    const deviceFilter = useSignal("ALL");
    const screenFilter = useSignal("ALL");
    const dateBatchFilter = useSignal<"ALL" | "1D" | "3D" | "7D" | "30D" | "CUSTOM">("ALL");
    const fromDate = useSignal("");
    const toDate = useSignal("");
    const downloadFormat = useSignal<"json" | "csv" | "txt">("json");
    const isDownloading = useSignal(false);
    const searchQuery = useSignal("");
    const selectedId = useSignal<string | null>(null);
    const selectedIds = useSignal<string[]>([]);
    const isBulkUpdating = useSignal(false);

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
            const res = await fetch(`${API_BASE}/api/admin/crashes?limit=1000`, {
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
        return Array.from(set).sort();
    });

    const platforms = useComputed$(() => {
        const set = new Set<string>();
        for (const c of crashes.value) {
            if (c.platform) set.add(c.platform);
        }
        return Array.from(set).sort();
    });

    const sources = useComputed$(() => {
        const set = new Set<string>();
        for (const c of crashes.value) {
            if (c.source) set.add(c.source);
        }
        return Array.from(set).sort();
    });

    const errorTypes = useComputed$(() => {
        const set = new Set<string>();
        for (const c of crashes.value) {
            if (c.errorType) set.add(c.errorType);
        }
        return Array.from(set).sort();
    });

    const devices = useComputed$(() => {
        const set = new Set<string>();
        for (const c of crashes.value) {
            if (c.deviceModel) set.add(c.deviceModel);
        }
        return Array.from(set).sort();
    });

    const screens = useComputed$(() => {
        const set = new Set<string>();
        for (const c of crashes.value) {
            if (c.screen) set.add(c.screen);
        }
        return Array.from(set).sort();
    });

    const hasActiveFilters = useComputed$(() => {
        return (
            statusFilter.value !== "ALL" ||
            versionFilter.value !== "ALL" ||
            platformFilter.value !== "ALL" ||
            sourceFilter.value !== "ALL" ||
            errorTypeFilter.value !== "ALL" ||
            deviceFilter.value !== "ALL" ||
            screenFilter.value !== "ALL" ||
            dateBatchFilter.value !== "ALL" ||
            searchQuery.value.trim().length > 0
        );
    });

    const clearFilters$ = $(() => {
        statusFilter.value = "ALL";
        versionFilter.value = "ALL";
        platformFilter.value = "ALL";
        sourceFilter.value = "ALL";
        errorTypeFilter.value = "ALL";
        deviceFilter.value = "ALL";
        screenFilter.value = "ALL";
        dateBatchFilter.value = "ALL";
        fromDate.value = "";
        toDate.value = "";
        searchQuery.value = "";
    });

    const filteredCrashes = useComputed$(() => {
        const q = searchQuery.value.trim().toLowerCase();
        const nowMs = Date.now();
        const batchDaysMap: Record<string, number> = { "1D": 1, "3D": 3, "7D": 7, "30D": 30 };
        const batchDays = batchDaysMap[dateBatchFilter.value] ?? null;
        const fromMs = dateBatchFilter.value === "CUSTOM" && fromDate.value
            ? new Date(`${fromDate.value}T00:00:00`).getTime()
            : null;
        const toMs = dateBatchFilter.value === "CUSTOM" && toDate.value
            ? new Date(`${toDate.value}T23:59:59.999`).getTime()
            : null;

        return crashes.value.filter((c) => {
            if (statusFilter.value !== "ALL" && c.status !== statusFilter.value) return false;
            if (versionFilter.value !== "ALL" && c.appVersion !== versionFilter.value) return false;
            if (platformFilter.value !== "ALL" && c.platform !== platformFilter.value) return false;
            if (sourceFilter.value !== "ALL" && c.source !== sourceFilter.value) return false;
            if (errorTypeFilter.value !== "ALL" && c.errorType !== errorTypeFilter.value) return false;
            if (deviceFilter.value !== "ALL" && c.deviceModel !== deviceFilter.value) return false;
            if (screenFilter.value !== "ALL" && (c.screen || "") !== screenFilter.value) return false;

            const createdMs = new Date(c.createdAt.endsWith("Z") ? c.createdAt : `${c.createdAt}Z`).getTime();
            if (batchDays !== null && !Number.isNaN(createdMs)) {
                if (nowMs - createdMs > batchDays * 86_400_000) return false;
            }
            if (fromMs !== null && !Number.isNaN(fromMs) && !Number.isNaN(createdMs) && createdMs < fromMs) return false;
            if (toMs !== null && !Number.isNaN(toMs) && !Number.isNaN(createdMs) && createdMs > toMs) return false;

            if (q) {
                const hay = [
                    c.errorType,
                    c.errorMessage,
                    c.deviceModel,
                    c.userEmail || "",
                    c.userId || "",
                    c.screen || "",
                    c.appVersion,
                    c.platform,
                    c.source,
                    c.stackTrace,
                    c.breadcrumbs || "",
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

    const toggleSelectId$ = $((id: string) => {
        const cur = selectedIds.value;
        if (cur.includes(id)) {
            selectedIds.value = cur.filter((x) => x !== id);
        } else {
            selectedIds.value = [...cur, id];
        }
    });

    const selectAllFiltered$ = $(() => {
        const visibleIds = filteredCrashes.value.map((c) => c.id);
        const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.value.includes(id));
        if (allSelected) {
            selectedIds.value = [];
        } else {
            selectedIds.value = visibleIds;
        }
    });

    const selectAllOpen$ = $(() => {
        const openIds = filteredCrashes.value.filter((c) => c.status === "OPEN").map((c) => c.id);
        if (openIds.length === 0) {
            notify.error("No OPEN reports in current filter");
            return;
        }
        selectedIds.value = openIds;
    });

    const bulkUpdateStatus$ = $(async (newStatus: CrashStatus) => {
        const ids = selectedIds.value;
        if (ids.length === 0) return;
        const token = getTokenFromCookie();
        if (!token) {
            notify.error("Admin session missing. Please sign in again.");
            return;
        }

        isBulkUpdating.value = true;
        try {
            const succeededSet = new Set<string>();
            let bulkEndpointAvailable = true;

            for (let i = 0; i < ids.length; i += 250) {
                const chunk = ids.slice(i, i + 250);
                const res = await fetch(`${API_BASE}/api/admin/crashes/bulk`, {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ ids: chunk, status: newStatus }),
                });
                if (res.ok) {
                    const data = (await res.json()) as { ok?: boolean };
                    if (data.ok) {
                        for (const id of chunk) succeededSet.add(id);
                        continue;
                    }
                }
                if (res.status === 404 || res.status === 405) {
                    bulkEndpointAvailable = false;
                    break;
                }
            }

            if (!bulkEndpointAvailable) {
                const remaining = ids.filter((id) => !succeededSet.has(id));
                for (let i = 0; i < remaining.length; i += 6) {
                    const batch = remaining.slice(i, i + 6);
                    await Promise.all(
                        batch.map(async (id) => {
                            try {
                                const r = await fetch(`${API_BASE}/api/admin/crashes/${id}`, {
                                    method: "PATCH",
                                    headers: {
                                        "Content-Type": "application/json",
                                        Authorization: `Bearer ${token}`,
                                    },
                                    body: JSON.stringify({ status: newStatus }),
                                });
                                if (r.ok) {
                                    succeededSet.add(id);
                                }
                            } catch {
                                // Tracked via succeededSet omission
                            }
                        }),
                    );
                }
            }

            if (succeededSet.size > 0) {
                crashes.value = crashes.value.map((c) =>
                    succeededSet.has(c.id) ? { ...c, status: newStatus } : c,
                );
                if (selectedId.value && succeededSet.has(selectedId.value)) {
                    editStatus.value = newStatus;
                }
            }

            const failedCount = ids.length - succeededSet.size;
            selectedIds.value = ids.filter((id) => !succeededSet.has(id));

            if (failedCount === 0) {
                notify.success(`Updated ${succeededSet.size} report(s) to ${newStatus}`);
            } else if (succeededSet.size > 0) {
                notify.error(`Updated ${succeededSet.size}, failed ${failedCount} report(s)`);
            } else {
                notify.error("Could not update selected crash reports");
            }

            await fetchCrashes$(true);
        } catch (err: any) {
            notify.error(err?.message || "Could not update selected crash reports");
        } finally {
            isBulkUpdating.value = false;
        }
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

    const downloadSingleCrash$ = $((crash: AppCrashReport) => {
        const fmt = downloadFormat.value;
        const { content, mime, ext } = formatReportsContent([crash], fmt);
        triggerDownload(`crash-${crash.id}.${ext}`, content, mime);
        notify.success(`Downloaded ${crash.id}.${ext}`);
    });

    const downloadBatch$ = $(async (overrideDays?: number) => {
        const token = getTokenFromCookie();
        if (!token) {
            notify.error("Admin session missing. Please sign in again.");
            return;
        }
        isDownloading.value = true;
        try {
            const qp = new URLSearchParams();
            qp.set("limit", "5000");
            if (statusFilter.value !== "ALL") qp.set("status", statusFilter.value);
            if (versionFilter.value !== "ALL") qp.set("appVersion", versionFilter.value);
            if (platformFilter.value !== "ALL") qp.set("platform", platformFilter.value);
            if (sourceFilter.value !== "ALL") qp.set("source", sourceFilter.value);
            if (errorTypeFilter.value !== "ALL") qp.set("errorType", errorTypeFilter.value);
            if (deviceFilter.value !== "ALL") qp.set("deviceModel", deviceFilter.value);
            if (screenFilter.value !== "ALL") qp.set("screen", screenFilter.value);
            if (searchQuery.value.trim()) qp.set("search", searchQuery.value.trim());

            let label = "filtered";
            if (overrideDays) {
                qp.set("days", String(overrideDays));
                label = `${overrideDays}d-batch`;
            } else if (dateBatchFilter.value === "1D") {
                qp.set("days", "1");
                label = "1d-batch";
            } else if (dateBatchFilter.value === "3D") {
                qp.set("days", "3");
                label = "3d-batch";
            } else if (dateBatchFilter.value === "7D") {
                qp.set("days", "7");
                label = "7d-batch";
            } else if (dateBatchFilter.value === "30D") {
                qp.set("days", "30");
                label = "30d-batch";
            } else if (dateBatchFilter.value === "CUSTOM") {
                if (fromDate.value) qp.set("from", fromDate.value);
                if (toDate.value) qp.set("to", toDate.value);
                label = `${fromDate.value || "start"}_to_${toDate.value || "now"}`;
            }

            const res = await fetch(`${API_BASE}/api/admin/crashes?${qp.toString()}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const data = (await res.json()) as { ok?: boolean; crashes?: AppCrashReport[]; error?: string };
            if (!res.ok || !data.ok) {
                throw new Error(data.error || "Failed to export crash reports");
            }
            const items = data.crashes || [];
            if (items.length === 0) {
                notify.error("No crash reports match this batch/filter");
                return;
            }
            const fmt = downloadFormat.value;
            const { content, mime, ext } = formatReportsContent(items, fmt);
            const stamp = new Date().toISOString().slice(0, 10);
            triggerDownload(`crash-reports-${label}-${stamp}.${ext}`, content, mime);
            notify.success(`Downloaded ${items.length} report(s) (${label}.${ext})`);
        } catch (err: any) {
            notify.error(err?.message || "Could not download crash report batch");
        } finally {
            isDownloading.value = false;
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
                    <div class="flex flex-wrap items-center gap-1.5">
                        <select
                            value={downloadFormat.value}
                            onChange$={(e) => {
                                downloadFormat.value = (e.target as HTMLSelectElement).value as "json" | "csv" | "txt";
                            }}
                            class="px-2 py-1.5 rounded-[4px] text-xs font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white"
                            title="Export format"
                        >
                            <option value="json">JSON</option>
                            <option value="csv">CSV</option>
                            <option value="txt">TXT</option>
                        </select>
                        <button
                            type="button"
                            onClick$={() => downloadBatch$(1)}
                            disabled={isDownloading.value}
                            class="px-2.5 py-1.5 rounded-[4px] text-xs font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] disabled:opacity-50 cursor-pointer"
                            title="Download last 1 day batch"
                        >
                            Download 1D
                        </button>
                        <button
                            type="button"
                            onClick$={() => downloadBatch$(3)}
                            disabled={isDownloading.value}
                            class="px-2.5 py-1.5 rounded-[4px] text-xs font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] disabled:opacity-50 cursor-pointer"
                            title="Download last 3 days batch"
                        >
                            Download 3D
                        </button>
                        <button
                            type="button"
                            onClick$={() => downloadBatch$()}
                            disabled={isDownloading.value}
                            class="px-3 py-1.5 rounded-[4px] text-xs font-semibold bg-[#4352a5] text-white hover:bg-[#384691] disabled:opacity-50 cursor-pointer"
                            title="Download all reports matching current filters"
                        >
                            {isDownloading.value ? "Downloading..." : "Download Filtered"}
                        </button>
                        <button
                            type="button"
                            onClick$={() => fetchCrashes$(true)}
                            disabled={isRefreshing.value}
                            class="px-3 py-1.5 rounded-[4px] text-xs font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] disabled:opacity-50 cursor-pointer"
                        >
                            {isRefreshing.value ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>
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
                <div class="flex flex-col gap-2">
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

                        <div class="flex flex-wrap items-center gap-1">
                            {(
                                [
                                    { id: "ALL", label: "All Time" },
                                    { id: "1D", label: "1 Day" },
                                    { id: "3D", label: "3 Days" },
                                    { id: "7D", label: "7 Days" },
                                    { id: "30D", label: "30 Days" },
                                    { id: "CUSTOM", label: "Custom" },
                                ] as const
                            ).map((b) => (
                                <button
                                    key={b.id}
                                    type="button"
                                    onClick$={() => {
                                        dateBatchFilter.value = b.id;
                                    }}
                                    class={[
                                        "px-2 py-1 rounded-[4px] text-[11px] font-semibold border transition-colors cursor-pointer",
                                        dateBatchFilter.value === b.id
                                            ? "bg-[#4352a5] text-white border-[#4352a5]"
                                            : "bg-white dark:bg-[#1a1b26] text-[#767683] dark:text-[#94a3b8] border-[#c6c5d3] dark:border-[#1e2030] hover:text-[#1b1b21] dark:hover:text-white",
                                    ].join(" ")}
                                >
                                    {b.label}
                                </button>
                            ))}
                        </div>

                        {dateBatchFilter.value === "CUSTOM" && (
                            <div class="flex items-center gap-1.5">
                                <input
                                    type="date"
                                    value={fromDate.value}
                                    onInput$={(e) => {
                                        fromDate.value = (e.target as HTMLInputElement).value;
                                    }}
                                    class="px-2 py-1 rounded-[4px] text-[11px] border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#0d0e14] text-[#1b1b21] dark:text-white"
                                />
                                <span class="text-[11px] text-[#767683]">to</span>
                                <input
                                    type="date"
                                    value={toDate.value}
                                    onInput$={(e) => {
                                        toDate.value = (e.target as HTMLInputElement).value;
                                    }}
                                    class="px-2 py-1 rounded-[4px] text-[11px] border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#0d0e14] text-[#1b1b21] dark:text-white"
                                />
                            </div>
                        )}
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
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

                        <select
                            value={platformFilter.value}
                            onChange$={(e) => {
                                platformFilter.value = (e.target as HTMLSelectElement).value;
                            }}
                            class="px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white"
                        >
                            <option value="ALL">All Platforms</option>
                            {platforms.value.map((p) => (
                                <option key={p} value={p}>
                                    {p}
                                </option>
                            ))}
                        </select>

                        <select
                            value={sourceFilter.value}
                            onChange$={(e) => {
                                sourceFilter.value = (e.target as HTMLSelectElement).value;
                            }}
                            class="px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white"
                        >
                            <option value="ALL">All Sources</option>
                            {sources.value.map((s) => (
                                <option key={s} value={s}>
                                    {s}
                                </option>
                            ))}
                        </select>

                        <select
                            value={errorTypeFilter.value}
                            onChange$={(e) => {
                                errorTypeFilter.value = (e.target as HTMLSelectElement).value;
                            }}
                            class="px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white max-w-[180px]"
                        >
                            <option value="ALL">All Error Types</option>
                            {errorTypes.value.map((et) => (
                                <option key={et} value={et}>
                                    {et}
                                </option>
                            ))}
                        </select>

                        <select
                            value={deviceFilter.value}
                            onChange$={(e) => {
                                deviceFilter.value = (e.target as HTMLSelectElement).value;
                            }}
                            class="px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white max-w-[160px]"
                        >
                            <option value="ALL">All Devices</option>
                            {devices.value.map((d) => (
                                <option key={d} value={d}>
                                    {d}
                                </option>
                            ))}
                        </select>

                        <select
                            value={screenFilter.value}
                            onChange$={(e) => {
                                screenFilter.value = (e.target as HTMLSelectElement).value;
                            }}
                            class="px-2.5 py-1 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white max-w-[160px]"
                        >
                            <option value="ALL">All Screens</option>
                            {screens.value.map((sc) => (
                                <option key={sc} value={sc}>
                                    {sc}
                                </option>
                            ))}
                        </select>

                        <input
                            type="text"
                            value={searchQuery.value}
                            onInput$={(e) => {
                                searchQuery.value = (e.target as HTMLInputElement).value;
                            }}
                            placeholder="Search exception, device, email, stack, breadcrumbs..."
                            class="flex-1 min-w-[200px] px-3 py-1.5 rounded-[4px] text-xs border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#0d0e14] text-[#1b1b21] dark:text-white placeholder:text-[#767683]"
                        />

                        {hasActiveFilters.value && (
                            <button
                                type="button"
                                onClick$={clearFilters$}
                                class="px-2.5 py-1.5 rounded-[4px] text-[11px] font-semibold border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                                Clear Filters
                            </button>
                        )}
                    </div>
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
                    <div class="px-3 py-2 border-b border-[#e3e3ec] dark:border-[#1e2030] text-[11px] font-semibold text-[#767683] dark:text-[#94a3b8] flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                            <input
                                type="checkbox"
                                checked={
                                    filteredCrashes.value.length > 0 &&
                                    filteredCrashes.value.every((c) => selectedIds.value.includes(c.id))
                                }
                                onChange$={selectAllFiltered$}
                                title="Select all filtered reports"
                                class="rounded border-[#c6c5d3] dark:border-[#1e2030] accent-[#4352a5] cursor-pointer"
                            />
                            <span>Reports ({filteredCrashes.value.length})</span>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick$={selectAllOpen$}
                                class="px-2 py-0.5 rounded-[3px] text-[10px] font-semibold border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                title="Select all OPEN reports in current view"
                            >
                                Select Open
                            </button>
                            {selectedIds.value.length > 0 && (
                                <button
                                    type="button"
                                    onClick$={() => {
                                        selectedIds.value = [];
                                    }}
                                    class="px-2 py-0.5 rounded-[3px] text-[10px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] text-[#767683] dark:text-[#94a3b8] hover:text-[#1b1b21] dark:hover:text-white cursor-pointer"
                                >
                                    Clear ({selectedIds.value.length})
                                </button>
                            )}
                        </div>
                    </div>

                    {selectedIds.value.length > 0 && (
                        <div class="px-3 py-2 border-b border-[#e3e3ec] dark:border-[#1e2030] bg-[#4352a5]/5 dark:bg-[#4352a5]/10 flex flex-wrap items-center justify-between gap-1.5">
                            <span class="text-[11px] font-bold text-[#1b1b21] dark:text-white">
                                {selectedIds.value.length} selected
                            </span>
                            <div class="flex flex-wrap items-center gap-1">
                                <button
                                    type="button"
                                    disabled={isBulkUpdating.value}
                                    onClick$={() => bulkUpdateStatus$("RESOLVED")}
                                    class="px-2 py-1 rounded-[3px] text-[10px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                >
                                    Resolve
                                </button>
                                <button
                                    type="button"
                                    disabled={isBulkUpdating.value}
                                    onClick$={() => bulkUpdateStatus$("INVESTIGATING")}
                                    class="px-2 py-1 rounded-[3px] text-[10px] font-bold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                                >
                                    Investigating
                                </button>
                                <button
                                    type="button"
                                    disabled={isBulkUpdating.value}
                                    onClick$={() => bulkUpdateStatus$("OPEN")}
                                    class="px-2 py-1 rounded-[3px] text-[10px] font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                                >
                                    Open
                                </button>
                                <button
                                    type="button"
                                    disabled={isBulkUpdating.value}
                                    onClick$={() => bulkUpdateStatus$("IGNORED")}
                                    class="px-2 py-1 rounded-[3px] text-[10px] font-bold bg-slate-600 text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                                >
                                    Ignore
                                </button>
                            </div>
                        </div>
                    )}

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
                                const isChecked = selectedIds.value.includes(crash.id);
                                return (
                                    <div
                                        key={crash.id}
                                        onClick$={() => selectCrash$(crash)}
                                        class={[
                                            "w-full text-left p-3 transition-colors cursor-pointer flex items-start gap-2.5",
                                            isSelected
                                                ? "bg-[#4352a5]/10 dark:bg-white/5 border-l-2 border-l-[#4352a5]"
                                                : "hover:bg-[#f8f9fc] dark:hover:bg-white/[0.02]",
                                        ].join(" ")}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onClick$={(e) => {
                                                e.stopPropagation();
                                            }}
                                            onChange$={() => toggleSelectId$(crash.id)}
                                            class="mt-0.5 rounded border-[#c6c5d3] dark:border-[#1e2030] accent-[#4352a5] cursor-pointer shrink-0"
                                        />
                                        <div class="flex-1 min-w-0">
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
                                        </div>
                                    </div>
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

                                <div class="flex items-center gap-1.5 shrink-0">
                                    <button
                                        type="button"
                                        onClick$={() => selectedCrash.value && downloadSingleCrash$(selectedCrash.value)}
                                        class="px-2.5 py-1.5 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] cursor-pointer"
                                    >
                                        Download
                                    </button>
                                    <button
                                        type="button"
                                        onClick$={() => selectedCrash.value && copyStackTrace$(selectedCrash.value)}
                                        class="px-2.5 py-1.5 rounded-[4px] text-[11px] font-semibold border border-[#c6c5d3] dark:border-[#1e2030] bg-white dark:bg-[#1a1b26] text-[#1b1b21] dark:text-white hover:border-[#4352a5] cursor-pointer"
                                    >
                                        Copy Trace
                                    </button>
                                </div>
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
