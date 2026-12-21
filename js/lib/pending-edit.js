let activeSave;

export function rememberEdit(node, save) {
  activeSave = { node, save };
}

export async function finishPendingEdit() {
  if (activeSave?.node.isConnected) await activeSave.save();
}
