import mongoose from "mongoose";

/** Compares the indexes declared in the Mongoose models with those in the database. */
export async function indexReport() {
  const report = [];
  for (const model of Object.values(mongoose.models).sort((a, b) => a.collection.collectionName.localeCompare(b.collection.collectionName))) {
    const { toCreate, toDrop } = await model.diffIndexes();
    report.push({ model: model.modelName, collection: model.collection.collectionName, missing: toCreate, extra: toDrop });
  }
  return report;
}

/** Builds missing indexes. Never drops anything: extra indexes are reported for a person to review. */
export async function createMissingIndexes() {
  for (const model of Object.values(mongoose.models)) await model.createIndexes();
}
