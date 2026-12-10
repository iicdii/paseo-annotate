/*
 * UI text in the nine languages the Paseo app ships. English is the source;
 * Korean is written by hand; the rest are translations open to correction.
 * The text sent to agents is not here: it stays English (shared/format.ts).
 */

const en = {
  source: {
    title: "Annotation",
    pickerTitle: "Attach a passage from earlier replies",
    searchPlaceholder: "Search earlier replies",
  },
  bar: {
    label: "Selection",
    add: "Add to chat",
    copy: "Copy",
    copied: "Copied",
  },
  badge: {
    edit: "Edit comment",
  },
  card: {
    placeholder: "Add an optional comment…",
    submit: "Add",
    save: "Save",
    delete: "Delete annotation",
  },
  toast: {
    deleted: "Annotation {{number}} deleted",
    undo: "Undo",
  },
  errors: {
    noComposer: "The message box of this chat is not available.",
    annotationGone: "This annotation is no longer in the message box.",
  },
} as const;

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

const ko: Shape<typeof en> = {
  source: {
    title: "인용",
    pickerTitle: "이전 답변에서 문단 첨부",
    searchPlaceholder: "이전 답변 검색",
  },
  bar: {
    label: "선택한 텍스트",
    add: "채팅에 추가",
    copy: "복사",
    copied: "복사됨",
  },
  badge: {
    edit: "코멘트 수정",
  },
  card: {
    placeholder: "코멘트 추가 (선택)…",
    submit: "추가",
    save: "저장",
    delete: "인용 삭제",
  },
  toast: {
    deleted: "인용 {{number}}번을 지웠습니다",
    undo: "되돌리기",
  },
  errors: {
    noComposer: "이 채팅의 입력창을 찾지 못했습니다.",
    annotationGone: "이 인용이 입력창에서 사라졌습니다.",
  },
};

const ja: Shape<typeof en> = {
  source: {
    title: "注釈",
    pickerTitle: "以前の返信から段落を添付",
    searchPlaceholder: "以前の返信を検索",
  },
  bar: {
    label: "選択範囲",
    add: "チャットに追加",
    copy: "コピー",
    copied: "コピーしました",
  },
  badge: {
    edit: "コメントを編集",
  },
  card: {
    placeholder: "コメントを追加（任意）…",
    submit: "追加",
    save: "保存",
    delete: "注釈を削除",
  },
  toast: {
    deleted: "注釈 {{number}} を削除しました",
    undo: "元に戻す",
  },
  errors: {
    noComposer: "このチャットの入力欄が見つかりません。",
    annotationGone: "この注釈は入力欄から削除されました。",
  },
};

const zhCN: Shape<typeof en> = {
  source: {
    title: "批注",
    pickerTitle: "从之前的回复中附加段落",
    searchPlaceholder: "搜索之前的回复",
  },
  bar: {
    label: "所选文字",
    add: "添加到聊天",
    copy: "复制",
    copied: "已复制",
  },
  badge: {
    edit: "编辑评论",
  },
  card: {
    placeholder: "添加评论（可选）…",
    submit: "添加",
    save: "保存",
    delete: "删除批注",
  },
  toast: {
    deleted: "已删除批注 {{number}}",
    undo: "撤销",
  },
  errors: {
    noComposer: "找不到此聊天的输入框。",
    annotationGone: "此批注已不在输入框中。",
  },
};

const es: Shape<typeof en> = {
  source: {
    title: "Anotación",
    pickerTitle: "Adjuntar un pasaje de respuestas anteriores",
    searchPlaceholder: "Buscar en respuestas anteriores",
  },
  bar: {
    label: "Selección",
    add: "Añadir al chat",
    copy: "Copiar",
    copied: "Copiado",
  },
  badge: {
    edit: "Editar comentario",
  },
  card: {
    placeholder: "Añade un comentario opcional…",
    submit: "Añadir",
    save: "Guardar",
    delete: "Eliminar anotación",
  },
  toast: {
    deleted: "Anotación {{number}} eliminada",
    undo: "Deshacer",
  },
  errors: {
    noComposer: "El cuadro de mensaje de este chat no está disponible.",
    annotationGone: "Esta anotación ya no está en el cuadro de mensaje.",
  },
};

const fr: Shape<typeof en> = {
  source: {
    title: "Annotation",
    pickerTitle: "Joindre un passage des réponses précédentes",
    searchPlaceholder: "Rechercher dans les réponses précédentes",
  },
  bar: {
    label: "Sélection",
    add: "Ajouter au chat",
    copy: "Copier",
    copied: "Copié",
  },
  badge: {
    edit: "Modifier le commentaire",
  },
  card: {
    placeholder: "Ajouter un commentaire facultatif…",
    submit: "Ajouter",
    save: "Enregistrer",
    delete: "Supprimer l’annotation",
  },
  toast: {
    deleted: "Annotation {{number}} supprimée",
    undo: "Annuler",
  },
  errors: {
    noComposer: "La zone de message de ce chat n’est pas disponible.",
    annotationGone: "Cette annotation n’est plus dans la zone de message.",
  },
};

const ptBR: Shape<typeof en> = {
  source: {
    title: "Anotação",
    pickerTitle: "Anexar um trecho de respostas anteriores",
    searchPlaceholder: "Pesquisar respostas anteriores",
  },
  bar: {
    label: "Seleção",
    add: "Adicionar ao chat",
    copy: "Copiar",
    copied: "Copiado",
  },
  badge: {
    edit: "Editar comentário",
  },
  card: {
    placeholder: "Adicione um comentário opcional…",
    submit: "Adicionar",
    save: "Salvar",
    delete: "Excluir anotação",
  },
  toast: {
    deleted: "Anotação {{number}} excluída",
    undo: "Desfazer",
  },
  errors: {
    noComposer: "A caixa de mensagem deste chat não está disponível.",
    annotationGone: "Esta anotação não está mais na caixa de mensagem.",
  },
};

const ru: Shape<typeof en> = {
  source: {
    title: "Аннотация",
    pickerTitle: "Прикрепить фрагмент из прошлых ответов",
    searchPlaceholder: "Поиск в прошлых ответах",
  },
  bar: {
    label: "Выделение",
    add: "Добавить в чат",
    copy: "Копировать",
    copied: "Скопировано",
  },
  badge: {
    edit: "Изменить комментарий",
  },
  card: {
    placeholder: "Добавьте комментарий (необязательно)…",
    submit: "Добавить",
    save: "Сохранить",
    delete: "Удалить аннотацию",
  },
  toast: {
    deleted: "Аннотация {{number}} удалена",
    undo: "Отменить",
  },
  errors: {
    noComposer: "Поле ввода этого чата недоступно.",
    annotationGone: "Эта аннотация больше не находится в поле ввода.",
  },
};

const ar: Shape<typeof en> = {
  source: {
    title: "تعليق توضيحي",
    pickerTitle: "إرفاق مقطع من الردود السابقة",
    searchPlaceholder: "البحث في الردود السابقة",
  },
  bar: {
    label: "التحديد",
    add: "إضافة إلى الدردشة",
    copy: "نسخ",
    copied: "تم النسخ",
  },
  badge: {
    edit: "تعديل التعليق",
  },
  card: {
    placeholder: "أضف تعليقًا اختياريًا…",
    submit: "إضافة",
    save: "حفظ",
    delete: "حذف التعليق التوضيحي",
  },
  toast: {
    deleted: "تم حذف التعليق التوضيحي {{number}}",
    undo: "تراجع",
  },
  errors: {
    noComposer: "مربع الرسائل لهذه الدردشة غير متاح.",
    annotationGone: "لم يعد هذا التعليق التوضيحي موجودًا في مربع الرسائل.",
  },
};

export const resources = { en, ko, ja, "zh-CN": zhCN, es, fr, "pt-BR": ptBR, ru, ar };
