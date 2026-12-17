export type CollectionItem = { id: string; title: string; photoIds: string[]; shareUrl: string | null };

export const MAX_COLLECTIONS = 30;
export const MAX_COLLECTION_TITLE = 60;

export const collectionTitleProblem = (title: string) =>
  !title ? "Give the collection a name." : title.length > MAX_COLLECTION_TITLE ? `Keep the name under ${MAX_COLLECTION_TITLE} characters.` : null;
