// The sources of OBS that record everything a computer plays. Since this version, OBS leaves out what it plays itself.
const RECORDERS = ['wasapi_output_capture', 'pulse_output_capture', 'coreaudio_output_capture'];
const LEAVES_ITSELF_OUT = 32;

/**
 * Whether viewers hear everything twice that the streamer hears through OBS, because it records the speakers as well.
 *
 * @param {(type: string, data?: object) => Promise<object>} request belongs to a connected client
 */
export async function hasEcho(request) {
  const { obsVersion } = await request('GetVersion');
  if (parseInt(obsVersion, 10) >= LEAVES_ITSELF_OUT) return false;

  async function isRecording({ inputName }) {
    const [{ inputMuted }, { videoActive }] = await Promise.all([
      request('GetInputMute', { inputName }),
      request('GetSourceActive', { sourceName: inputName }),
    ]);
    return videoActive && !inputMuted;
  }
  const { inputs } = await request('GetInputList'),
    recorders = inputs.filter(({ unversionedInputKind }) => RECORDERS.includes(unversionedInputKind));
  return (await Promise.all(recorders.map(isRecording))).includes(true);
}
