import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, Pressable, Text, View, type TextInputProps } from "react-native";
import { useComposers, useTranslation, type PluginClientContext, type PluginComposerPillItemProps,
  type PluginComposerPillPopoverProps } from "@getpaseo/plugin/client";
import { ComposerPill, Icon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { messages } from "./i18n";
import { identifierNumber } from "./preview-plan";
import { popoverPlan, rewriteDraft, UNDO_MS } from "./popover-plan";
import type { AnnotationRuntime } from "./runtime";
import { SOURCE_ID } from "./source";

type KeyEvent = Parameters<NonNullable<TextInputProps["onKeyPress"]>>[0];
type Row = ReturnType<typeof popoverPlan>["rows"][number];
type Undo = { expiresAt: number; timer: ReturnType<typeof setTimeout>; restore(): string | null; identifier: string };

export function createPill(client: PluginClientContext, runtime: AnnotationRuntime) {
  // The anchored pill and its portal mount separately, but share the last deletion per agent.
  const pending = new Map<string, Undo>();
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  function setUndo(agentId: string, next?: Undo) {
    clearTimeout(pending.get(agentId)?.timer);
    if (next) pending.set(agentId, next);
    else pending.delete(agentId);
    listeners.forEach(listener => listener());
  }

  function useItems(agentId: string) {
    const { t } = useTranslation(messages);
    const composer = useComposers({ agentId })[0];
    const undo = useSyncExternalStore(subscribe, () => pending.get(agentId));
    const items = composer?.attachments.filter(chip => chip.sourceId === SOURCE_ID).map(chip => chip.item) ?? [];
    return { t, items, undo, label: t("source.title") + " " + items.length, attachments: composer?.attachments };
  }

  function AnnotationsPill({ agentId, openPopover }: PluginComposerPillItemProps) {
    const { items, label, undo, attachments } = useItems(agentId);
    useEffect(() => { runtime.sync(agentId); }, [agentId, attachments]);
    if (!items.length && !undo) return null;
    return <ComposerPill icon="Quote" label={label} onPress={() => openPopover(Annotations)} />;
  }

  function Annotations({ theme, layout, agentId, close }: PluginComposerPillPopoverProps) {
    const { t, items, label, undo } = useItems(agentId);
    useSyncExternalStore(runtime.subscribeStore, runtime.storeVersion);
    const { rows, visible } = popoverPlan(items, t("source.title"), runtime.get, undo?.expiresAt);
    const [editing, setEditing] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [error, setError] = useState<string | null>(null);
    useEffect(() => { if (!visible) close(); }, [visible, close]);
    const c = theme.colors;
    const sm = theme.fontSize?.sm ?? 12;
    const base = theme.fontSize?.base ?? 14;
    const target = layout.compact ? 38 : 30;
    const line = { borderBottomWidth: 1, borderBottomColor: c.border };
    const horizontal = { flexDirection: "row", alignItems: "center", gap: 6 } as const;
    const heading = { flex: 1, color: c.foreground, fontSize: base, fontWeight: "600" } as const;
    const button = (name: string, title: string, onPress: () => void) => (
      <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
        style={{ width: target, height: target, alignItems: "center", justifyContent: "center" }}>
        <Icon name={name} size={16} color={c.foregroundMuted} />
      </Pressable>
    );
    function remove({ item, annotation, numbered }: Row) {
      const composer = client.composers({ agentId })[0];
      if (!composer) return setError(t("errors.noComposer"));
      let restore: Undo["restore"];
      if (annotation) {
        const deleted = runtime.remove(item.id);
        if (typeof deleted === "string") return setError(deleted);
        const comment = editing === item.id ? draft.trim() : null;
        restore = () => runtime.restore(deleted, comment);
      } else {
        const before = composer.attachments
          .filter(chip => chip.sourceId === SOURCE_ID)
          .map(chip => chip.item.id);
        const restored = numbered && editing === item.id
          ? { ...item, text: rewriteDraft(item.text, draft.trim()) }
          : { ...item };
        try { composer.removeAttachment({ sourceId: SOURCE_ID, itemId: item.id }); }
        catch { return setError(t("errors.annotationGone")); }
        runtime.sync(agentId);
        restore = () => runtime.restoreItem(agentId, before, restored);
      }
      if (editing === item.id) setEditing(null);
      setError(null);
      setUndo(agentId, { identifier: item.identifier, restore, expiresAt: Date.now() + UNDO_MS,
        timer: setTimeout(() => setUndo(agentId), UNDO_MS) });
    }
    function save(id: string) {
      const problem = runtime.edit(id, draft.trim(), agentId);
      setError(problem);
      if (!problem) setEditing(null);
    }
    function editor(row: Row) {
      const id = row.item.id;
      const cancel = () => { setEditing(null); setError(null); };
      // React Native Web forwards keydown events through TextInput.onKeyPress.
      const keys = Platform.OS === "web" ? {
        onKeyPress: (event: KeyEvent) => {
          const key = event.nativeEvent as typeof event.nativeEvent & {
            isComposing?: boolean; keyCode?: number;
            shiftKey?: boolean; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean;
          };
          if (key.isComposing || key.keyCode === 229) return;
          if (key.key !== "Enter" || key.shiftKey || key.altKey || key.ctrlKey || key.metaKey) return;
          event.preventDefault();
          event.stopPropagation();
          save(id);
        },
      } : {};
      return <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: c.border }}>
        {editing === id ? <View style={horizontal}>
          <TextInput {...keys} multiline autoFocus value={draft} onChangeText={setDraft}
            placeholder={t("card.placeholder")} placeholderTextColor={c.foregroundMuted}
            style={{ flex: 1, color: c.foreground, fontSize: base, maxHeight: 140 }} />
          {button("X", t("list.cancel"), cancel)}
          <Pressable accessibilityRole="button" accessibilityLabel={t("card.save")} onPress={() => save(id)}
            style={{ width: target, height: target, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.foreground,
              alignItems: "center", justifyContent: "center", opacity: draft.trim() ? 1 : 0.45 }}>
              <Icon name="ArrowUp" size={16} color={c.surface0} />
            </View>
          </Pressable>
        </View> : <Pressable accessibilityRole="button" style={{ ...horizontal, minHeight: target }}
          onPress={() => { setDraft(row.comment); setEditing(id); setError(null); }}>
          <Icon name="MessageSquare" size={13} color={c.foregroundMuted} />
          <Text style={{ flex: 1, fontSize: sm, color: row.comment ? c.foreground : c.foregroundMuted }}>
            {row.comment || t("card.placeholder")}
          </Text>
        </Pressable>}
      </View>;
    }

    const jump = runtime.canJump(agentId);
    return <View style={{ flex: 1, minHeight: 0 }}>
      {!layout.compact && <View style={{ ...horizontal, ...line, paddingHorizontal: 14, paddingVertical: 6 }}>
        <Text style={heading}>{label}</Text>
        {button("X", t("list.close"), close)}
      </View>}
      <ScrollView style={{ flex: 1 }}>
        {rows.map(row => <View key={row.item.id} style={{ ...line, paddingHorizontal: 14, paddingVertical: 12 }}>
          <View style={{ ...horizontal, marginBottom: 6 }}>
            <Text style={{ ...heading, fontSize: sm }}>{row.label}</Text>
            {jump && row.annotation && button("CornerUpLeft", t("list.jump"), () => {
              close();
              runtime.jump(row.annotation!);
            })}
            {button("Trash2", t("card.delete"), () => remove(row))}
          </View>
          <View style={{ borderStartWidth: 2, borderStartColor: "#3b82f6", paddingStart: 10 }}>
            <Text selectable style={{ color: c.foreground, fontSize: row.code ? theme.fontSize?.code ?? 12 : base,
              fontFamily: row.code ? (Platform.OS === "ios" ? "Menlo" : "monospace") : undefined }}>{row.quote}</Text>
          </View>
          {row.numbered && editor(row)}
        </View>)}
      </ScrollView>
      {error && <Text style={{ color: c.statusDanger, fontSize: sm, paddingHorizontal: 14, paddingVertical: 6 }}>{error}</Text>}
      {undo && <View style={{ ...horizontal, paddingHorizontal: 14, paddingVertical: 6 }}>
        <Text style={{ flex: 1, fontSize: sm, color: c.foregroundMuted }}>
          {identifierNumber(undo.identifier) !== null
            ? t("toast.deleted", { number: undo.identifier })
            : t("toast.deletedItem")}
        </Text>
        <Pressable accessibilityRole="button" style={{ minHeight: target, justifyContent: "center" }} onPress={() => {
          if (Date.now() >= undo.expiresAt) return;
          const problem = undo.restore();
          setError(problem);
          if (!problem) setUndo(agentId);
        }}>
          <Text style={{ color: c.foreground, fontSize: base }}>{t("toast.undo")}</Text>
        </Pressable>
      </View>}
    </View>;
  }

  return { AnnotationsPill, dispose() {
    pending.forEach(entry => clearTimeout(entry.timer));
    pending.clear();
    listeners.clear();
  } };
}
