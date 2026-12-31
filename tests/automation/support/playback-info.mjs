// A retry or a stream change may leave the earlier request on either node.
export async function latestPlaybackInfo(environment, field = 'response', paths = {}) {
  const primary = '#playbackController.0.#VideoPlaybackInfoTask1.' + field;
  const alternate = '#playbackController.0.#VideoPlaybackInfoTask2.' + field;
  const keys = { ...paths, primaryId: primary + '.requestId', alternateId: alternate + '.requestId' };
  const { results } = await environment.odc.getValues({
    requests: Object.fromEntries(Object.entries(keys).map(([key, keyPath]) => [key, { base: 'scene', keyPath }]))
  });
  const primaryId = results.primaryId?.value;
  const alternateId = results.alternateId?.value;
  const useAlternate = (alternateId ?? -1) > (primaryId ?? -1);
  return {
    path: useAlternate ? alternate : primary,
    requestId: useAlternate ? alternateId : primaryId,
    ...Object.fromEntries(Object.keys(paths).map(key => [key, results[key]?.value]))
  };
}
