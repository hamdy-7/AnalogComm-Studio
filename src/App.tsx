import { useEffect, useMemo, useRef, useState } from 'react';
import { createBuiltInMessage } from './audio/testSignals';
import { SIMULATION_CONFIG } from './config/simulationConfig';
import type {
  AngleDemodParams,
  AngleModParams,
  DemodulationParams,
  ModulationParams,
  NoiseChainParams,
  Signal,
  SuperhetParams,
  TestMessageId,
} from './dsp/types';
import { AppShell } from './ui/components/AppShell';
import { DemodulationLab } from './ui/pages/DemodulationLab';
import { FmLab } from './ui/pages/FmLab';
import { ModulationLab } from './ui/pages/ModulationLab';
import { NoiseLab, type NoiseLabSection } from './ui/pages/NoiseLab';
import { SuperhetFdmLab, type SuperhetFdmSection } from './ui/pages/SuperhetFdmLab';
import type { LabModuleId } from './ui/registry/moduleRegistry';
import type {
  DspWorkerRequest,
  DspWorkerResponse,
  FdmGroupWorkerParams,
  NoiseNarrowbandWorkerParams,
  NoiseSweepEntry,
  QamWorkerParams,
  StereoWorkerParams,
} from './workers/dspWorker';
import { DspWorkerClient } from './workers/workerClient';

export function App() {
  const [activeModule, setActiveModule] = useState<LabModuleId>('modulation');
  const [sourceId, setSourceId] = useState<TestMessageId>('single-tone');
  const [singleToneFreqHz, setSingleToneFreqHz] = useState<number>(
    SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ,
  );
  const [customSignal, setCustomSignal] = useState<Signal | null>(null);

  const [modParams, setModParams] = useState<ModulationParams>({
    scheme: 'AM',
    carrierFreqHz: SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ,
    carrierAmp: SIMULATION_CONFIG.CARRIER_AMP.DEFAULT_V,
    bandwidthHz: SIMULATION_CONFIG.MESSAGE_BW.DEFAULT_HZ,
    modIndex: SIMULATION_CONFIG.MOD_INDEX.DEFAULT,
    vestigeHz: SIMULATION_CONFIG.VSB_VESTIGE.DEFAULT_HZ,
    pilotRatio: SIMULATION_CONFIG.PILOT_RATIO.DEFAULT,
    includePilot: false,
    isSingleTone: true,
    singleToneFreqHz: SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ,
  });

  const [demodParams, setDemodParams] = useState<DemodulationParams>({
    detector: 'envelope-ideal',
    phaseErrorDeg: SIMULATION_CONFIG.PHASE_ERROR.DEFAULT_DEG,
    freqErrorHz: SIMULATION_CONFIG.FREQ_ERROR.DEFAULT_HZ,
    rcTimeConstantMs: SIMULATION_CONFIG.DIODE_RC.DEFAULT_MS,
    diodeDropV: SIMULATION_CONFIG.DIODE_RC.DEFAULT_DIODE_DROP_V,
    pilotRecoveryMethod: 'bpf',
  });

  const [angleModParams, setAngleModParams] = useState<AngleModParams>({
    scheme: 'FM',
    carrierFreqHz: SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ,
    carrierAmp: SIMULATION_CONFIG.CARRIER_AMP.DEFAULT_V,
    bandwidthHz: SIMULATION_CONFIG.MESSAGE_BW.DEFAULT_HZ,
    freqDeviationHz: 2_500,
    phaseDeviationRad: 2.0,
    isSingleTone: true,
    singleToneFreqHz: SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ,
  });

  const [angleDemodParams, setAngleDemodParams] = useState<AngleDemodParams>({
    scheme: 'FM',
    detector: 'discriminator-ideal',
    carrierFreqHz: SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ,
    freqDeviationHz: 2_500,
    phaseDeviationRad: 2.0,
  });

  const [timeWindowMs, setTimeWindowMs] = useState<number>(
    SIMULATION_CONFIG.UI.TIME_WINDOW_DEFAULT_MS,
  );
  const [spectrumTwoSided, setSpectrumTwoSided] = useState<boolean>(true);
  const [dspData, setDspData] = useState<DspWorkerResponse | null>(null);

  const [noiseSection, setNoiseSection] = useState<NoiseLabSection>('explorer');
  const [narrowbandParams, setNarrowbandParams] = useState<NoiseNarrowbandWorkerParams>({
    carrierFreqHz: SIMULATION_CONFIG.NOISE_LAB.CARRIER_FREQ_HZ,
    bandwidthHz: SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ,
    seconds: SIMULATION_CONFIG.NOISE_LAB.SWEEP_CLIP_SECONDS,
    seed: SIMULATION_CONFIG.NOISE_LAB.DEFAULT_SEED,
    sineAmplitude: 0,
  });
  const [noiseChainParams, setNoiseChainParams] = useState<NoiseChainParams>({
    scheme: 'FM',
    carrierFreqHz: SIMULATION_CONFIG.NOISE_LAB.CARRIER_FREQ_HZ,
    carrierAmp: SIMULATION_CONFIG.NOISE_LAB.CARRIER_AMP_V,
    bandwidthHz: SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ,
    modIndex: SIMULATION_CONFIG.NOISE_LAB.AM_MOD_INDEX,
    fmBeta: SIMULATION_CONFIG.NOISE_LAB.FM_BETA,
    snrInDb: SIMULATION_CONFIG.NOISE_LAB.SNR_IN_DB,
    seed: SIMULATION_CONFIG.NOISE_LAB.DEFAULT_SEED,
    isSingleTone: true,
    singleToneFreqHz: SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ,
  });
  const [sweepData, setSweepData] = useState<NoiseSweepEntry[] | null>(null);
  const [sweepRunning, setSweepRunning] = useState<boolean>(false);

  const [superhetSection, setSuperhetSection] = useState<SuperhetFdmSection>('superhet');
  const [superhetParams, setSuperhetParams] = useState<SuperhetParams>({
    stationFreqHz: SIMULATION_CONFIG.SUPERHET_LAB.stationFreqHz,
    ifFreqHz: SIMULATION_CONFIG.SUPERHET_LAB.ifFreqHz,
    conversion: SIMULATION_CONFIG.SUPERHET_LAB.conversion,
    rfBandwidthHz: SIMULATION_CONFIG.SUPERHET_LAB.rfBandwidthHz,
    rfOrder: SIMULATION_CONFIG.SUPERHET_LAB.rfOrder,
    ifBandwidthHz: SIMULATION_CONFIG.SUPERHET_LAB.ifBandwidthHz,
    ifOrder: SIMULATION_CONFIG.SUPERHET_LAB.ifOrder,
    bandwidthHz: SIMULATION_CONFIG.SUPERHET_LAB.bandwidthHz,
    carrierAmp: SIMULATION_CONFIG.CARRIER_AMP.DEFAULT_V,
    modIndex: SIMULATION_CONFIG.SUPERHET_LAB.modIndex,
    imageStation: { enabled: false, amplitudeRatio: SIMULATION_CONFIG.SUPERHET_LAB.imageAmpRatio },
    adjacentStation: {
      enabled: false,
      offsetHz: SIMULATION_CONFIG.SUPERHET_LAB.adjacentOffsetHz,
      amplitudeRatio: SIMULATION_CONFIG.SUPERHET_LAB.adjacentAmpRatio,
    },
    agcEnabled: true,
    inputLevel: 1.0,
  });
  const [fdmGroupParams, setFdmGroupParams] = useState<FdmGroupWorkerParams>({
    convention: 'lsb-64-108',
    userChannel: 1,
    selectedRxChannel: 1,
  });
  const [fdmGroupData, setFdmGroupData] = useState<DspWorkerResponse['fdmGroup'] | null>(null);
  const [fdmGroupAudio, setFdmGroupAudio] = useState<DspWorkerResponse['audioBuffers'] | null>(null);
  const [fdmRunning, setFdmRunning] = useState<boolean>(false);
  const [fdmSupergroupData, setFdmSupergroupData] = useState<DspWorkerResponse['fdmSupergroup'] | null>(null);
  const [supergroupRunning, setSupergroupRunning] = useState<boolean>(false);
  const [stereoParams, setStereoParams] = useState<StereoWorkerParams>({
    pilotAmp: SIMULATION_CONFIG.STEREO_LAB.DEFAULT_PILOT_AMP,
    pilotPhaseErrorRad: 0,
    receiverMode: 'stereo',
    messageChoice: 'both',
  });
  const [qamParams, setQamParams] = useState<QamWorkerParams>({
    carrierFreqHz: SIMULATION_CONFIG.QAM_LAB.CARRIER_FREQ_HZ,
    carrierAmp: SIMULATION_CONFIG.QAM_LAB.CARRIER_AMP_V,
    bandwidthHz: SIMULATION_CONFIG.QAM_LAB.BANDWIDTH_HZ,
    phaseErrorRad: SIMULATION_CONFIG.QAM_LAB.PHASE_ERROR_RAD,
    tone1Hz: 1000,
    tone2Hz: 2000,
  });

  const workerRef = useRef<DspWorkerClient | null>(null);

  useEffect(() => {
    workerRef.current = new DspWorkerClient();
    return () => {
      workerRef.current?.dispose();
      workerRef.current = null;
    };
  }, []);

  const messageSignal = useMemo<Signal>(() => {
    if (sourceId === 'custom' && customSignal) {
      return customSignal;
    }
    const builtInId = sourceId === 'custom' ? 'single-tone' : sourceId;
    return createBuiltInMessage(builtInId, singleToneFreqHz);
  }, [sourceId, singleToneFreqHz, customSignal]);

  const effectiveModParams = useMemo<ModulationParams>(
    () => ({
      ...modParams,
      isSingleTone: sourceId === 'single-tone',
      singleToneFreqHz: sourceId === 'single-tone' ? singleToneFreqHz : undefined,
    }),
    [modParams, sourceId, singleToneFreqHz],
  );

  const effectiveAngleModParams = useMemo<AngleModParams>(
    () => ({
      ...angleModParams,
      isSingleTone: sourceId === 'single-tone',
      singleToneFreqHz: sourceId === 'single-tone' ? singleToneFreqHz : angleModParams.singleToneFreqHz,
    }),
    [angleModParams, sourceId, singleToneFreqHz],
  );

  const effectiveAngleDemodParams = useMemo<AngleDemodParams>(
    () => ({
      ...angleDemodParams,
      scheme: angleModParams.scheme,
      carrierFreqHz: angleModParams.carrierFreqHz,
      freqDeviationHz: angleModParams.freqDeviationHz,
      phaseDeviationRad: angleModParams.phaseDeviationRad,
    }),
    [angleDemodParams, angleModParams],
  );

  const effectiveNoiseChainParams = useMemo<NoiseChainParams>(
    () => ({
      ...noiseChainParams,
      isSingleTone: sourceId === 'single-tone',
      singleToneFreqHz:
        sourceId === 'single-tone' ? singleToneFreqHz : noiseChainParams.singleToneFreqHz,
    }),
    [noiseChainParams, sourceId, singleToneFreqHz],
  );

  const handleRunNoiseSweep = () => {
    const client = workerRef.current;
    if (!client || sweepRunning) return;
    setSweepRunning(true);
    const snrInDbList = Array.from({ length: 21 }, (_, idx) => idx * 2);
    const base: NoiseChainParams = {
      ...effectiveNoiseChainParams,
      carrierFreqHz: SIMULATION_CONFIG.NOISE_LAB.CARRIER_FREQ_HZ,
      carrierAmp: SIMULATION_CONFIG.NOISE_LAB.CARRIER_AMP_V,
      bandwidthHz: SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ,
      modIndex: SIMULATION_CONFIG.NOISE_LAB.AM_MOD_INDEX,
      seed: SIMULATION_CONFIG.NOISE_LAB.DEFAULT_SEED,
    };
    void client
      .compute({
        kind: 'noiseSweep',
        messageSamples: messageSignal.samples,
        sampleRate: messageSignal.sampleRate,
        messageLabel: messageSignal.meta.label ?? 'Message',
        noiseSweepParams: {
          snrInDbList,
          configs: [
            { params: { ...base, scheme: 'DSB-SC' }, normalizedBandwidth: 2 },
            { params: { ...base, scheme: 'SSB' }, normalizedBandwidth: 1 },
            { params: { ...base, scheme: 'AM-env' }, normalizedBandwidth: 2 },
            { params: { ...base, scheme: 'FM', fmBeta: 2 }, normalizedBandwidth: 2 * (2 + 1) },
            { params: { ...base, scheme: 'FM', fmBeta: 5 }, normalizedBandwidth: 2 * (5 + 1) },
          ],
        },
        runDemodulation: false,
        runMatrix: false,
        timeWindowMs,
        spectrumTwoSided,
      })
      .then((res) => {
        if (res.noiseSweep) {
          setSweepData(res.noiseSweep);
        }
      })
      .catch(() => {
        // Ignore superseded or cancelled worker promises
      })
      .finally(() => {
        setSweepRunning(false);
      });
  };

  const handleRunFdmGroup = () => {
    const client = workerRef.current;
    if (!client || fdmRunning) return;
    setFdmRunning(true);
    void client
      .compute({
        kind: 'fdmGroup',
        messageSamples: messageSignal.samples,
        sampleRate: messageSignal.sampleRate,
        messageLabel: messageSignal.meta.label ?? 'Message',
        fdmGroupParams,
        runDemodulation: false,
        runMatrix: false,
        timeWindowMs,
        spectrumTwoSided,
      })
      .then((res) => {
        if (res.fdmGroup) {
          setFdmGroupData(res.fdmGroup);
          setFdmGroupAudio(res.audioBuffers);
        }
      })
      .catch(() => {
        // Ignore superseded promises
      })
      .finally(() => {
        setFdmRunning(false);
      });
  };

  const handleRunFdmSupergroup = () => {
    const client = workerRef.current;
    if (!client || supergroupRunning) return;
    setSupergroupRunning(true);
    void client
      .compute({
        kind: 'fdmSupergroup',
        messageSamples: messageSignal.samples,
        sampleRate: messageSignal.sampleRate,
        messageLabel: messageSignal.meta.label ?? 'Message',
        fdmSupergroupParams: {
          convention: fdmGroupParams.convention,
          userChannel: fdmGroupParams.userChannel,
        },
        runDemodulation: false,
        runMatrix: false,
        timeWindowMs,
        spectrumTwoSided,
      })
      .then((res) => {
        if (res.fdmSupergroup) {
          setFdmSupergroupData(res.fdmSupergroup);
        }
      })
      .catch(() => {
        // Ignore superseded promises
      })
      .finally(() => {
        setSupergroupRunning(false);
      });
  };

  useEffect(() => {
    if (activeModule === 'noise' && noiseSection === 'comparison') {
      return; // Sweep runs only when user presses "Run sweep"
    }
    if (activeModule === 'superhet' && superhetSection === 'fdm') {
      return; // FDM Group & Supergroup run only on explicit button clicks
    }
    const timer = window.setTimeout(() => {
      const client = workerRef.current;
      if (!client) return;

      let payload: Omit<DspWorkerRequest, 'requestId'>;
      if (activeModule === 'superhet') {
        if (superhetSection === 'superhet') {
          payload = {
            kind: 'superhet',
            messageSamples: messageSignal.samples,
            sampleRate: messageSignal.sampleRate,
            messageLabel: messageSignal.meta.label ?? 'Message',
            superhetParams,
            runDemodulation: false,
            runMatrix: false,
            timeWindowMs,
            spectrumTwoSided,
          };
        } else if (superhetSection === 'stereo') {
          payload = {
            kind: 'stereo',
            messageSamples: messageSignal.samples,
            sampleRate: messageSignal.sampleRate,
            messageLabel: messageSignal.meta.label ?? 'Message',
            stereoParams,
            runDemodulation: false,
            runMatrix: false,
            timeWindowMs,
            spectrumTwoSided,
          };
        } else {
          payload = {
            kind: 'qam',
            messageSamples: messageSignal.samples,
            sampleRate: messageSignal.sampleRate,
            messageLabel: messageSignal.meta.label ?? 'Message',
            qamParams,
            runDemodulation: false,
            runMatrix: false,
            timeWindowMs,
            spectrumTwoSided,
          };
        }
      } else if (activeModule === 'noise') {
        payload =
          noiseSection === 'explorer'
            ? {
                kind: 'noiseNarrowband',
                messageSamples: messageSignal.samples,
                sampleRate: messageSignal.sampleRate,
                messageLabel: messageSignal.meta.label ?? 'Message',
                noiseNarrowbandParams: narrowbandParams,
                runDemodulation: false,
                runMatrix: false,
                timeWindowMs,
                spectrumTwoSided,
              }
            : {
                kind: 'noiseChain',
                messageSamples: messageSignal.samples,
                sampleRate: messageSignal.sampleRate,
                messageLabel: messageSignal.meta.label ?? 'Message',
                noiseChainParams: effectiveNoiseChainParams,
                runDemodulation: false,
                runMatrix: false,
                timeWindowMs,
                spectrumTwoSided,
              };
      } else if (activeModule === 'fm') {
        payload = {
          kind: 'angle',
          messageSamples: messageSignal.samples,
          sampleRate: messageSignal.sampleRate,
          messageLabel: messageSignal.meta.label ?? 'Message',
          angleModParams: effectiveAngleModParams,
          angleDemodParams: effectiveAngleDemodParams,
          runDemodulation: true,
          runMatrix: false,
          timeWindowMs,
          spectrumTwoSided,
        };
      } else {
        payload = {
          kind: 'amplitude',
          messageSamples: messageSignal.samples,
          sampleRate: messageSignal.sampleRate,
          messageLabel: messageSignal.meta.label ?? 'Message',
          modulationParams: effectiveModParams,
          demodulationParams: demodParams,
          runDemodulation: activeModule === 'demodulation',
          runMatrix: activeModule === 'demodulation',
          timeWindowMs,
          spectrumTwoSided,
        };
      }

      void client
        .compute(payload)
        .then((res) => {
          setDspData(res);
        })
        .catch(() => {
          // Ignore superseded or cancelled worker promises
        });
    }, SIMULATION_CONFIG.UI.DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [
    messageSignal,
    effectiveModParams,
    demodParams,
    effectiveAngleModParams,
    effectiveAngleDemodParams,
    effectiveNoiseChainParams,
    narrowbandParams,
    noiseSection,
    superhetSection,
    superhetParams,
    stereoParams,
    qamParams,
    activeModule,
    timeWindowMs,
    spectrumTwoSided,
  ]);

  // Transmission / Carson bandwidth B_T for FM/PM and Noise & SNR Nyquist checks:
  //   FM: B_T = 2 * (delta_f + f_m) [single-tone] or 2 * (delta_f + W) [general]
  //   PM: B_T = 2 * (delta_phi + 1) * W
  //   Noise & SNR: B_T = 2*(fmBeta + 1)*W (FM), W (SSB), 2*W (AM/DSB-SC/narrowband)
  const transmissionBandwidthHz = useMemo<number | undefined>(() => {
    if (activeModule === 'fm') {
      if (effectiveAngleModParams.scheme === 'FM') {
        const baseW =
          effectiveAngleModParams.isSingleTone && effectiveAngleModParams.singleToneFreqHz > 0
            ? effectiveAngleModParams.singleToneFreqHz
            : effectiveAngleModParams.bandwidthHz;
        return 2 * (effectiveAngleModParams.freqDeviationHz + baseW);
      }
      return 2 * (effectiveAngleModParams.phaseDeviationRad + 1) * effectiveAngleModParams.bandwidthHz;
    }
    if (activeModule === 'noise') {
      if (noiseSection === 'explorer') {
        return 2 * narrowbandParams.bandwidthHz;
      }
      if (noiseChainParams.scheme === 'FM') {
        return 2 * (noiseChainParams.fmBeta + 1) * noiseChainParams.bandwidthHz;
      }
      if (noiseChainParams.scheme === 'SSB') {
        return noiseChainParams.bandwidthHz;
      }
      return 2 * noiseChainParams.bandwidthHz;
    }
    return undefined;
  }, [activeModule, effectiveAngleModParams, noiseSection, narrowbandParams.bandwidthHz, noiseChainParams]);

  return (
    <AppShell
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      carrierFreqHz={
        activeModule === 'fm'
          ? angleModParams.carrierFreqHz
          : activeModule === 'noise'
            ? noiseSection === 'explorer'
              ? narrowbandParams.carrierFreqHz
              : noiseChainParams.carrierFreqHz
            : modParams.carrierFreqHz
      }
      bandwidthHz={
        activeModule === 'fm'
          ? angleModParams.bandwidthHz
          : activeModule === 'noise'
            ? noiseSection === 'explorer'
              ? narrowbandParams.bandwidthHz
              : noiseChainParams.bandwidthHz
            : modParams.bandwidthHz
      }
      transmissionBandwidthHz={transmissionBandwidthHz}
      workerElapsedMs={dspData?.elapsedMs}
    >
      {activeModule === 'modulation' ? (
        <ModulationLab
          sourceId={sourceId}
          onSelectSource={(id) => setSourceId(id)}
          singleToneFreqHz={singleToneFreqHz}
          onSingleToneFreqChange={setSingleToneFreqHz}
          customLabel={customSignal?.meta.label}
          onCustomSignalLoaded={(sig) => {
            setCustomSignal(sig);
            setSourceId('custom');
          }}
          modParams={modParams}
          onModParamsChange={setModParams}
          timeWindowMs={timeWindowMs}
          onTimeWindowMsChange={setTimeWindowMs}
          spectrumTwoSided={spectrumTwoSided}
          onSpectrumTwoSidedChange={setSpectrumTwoSided}
          dspData={dspData}
        />
      ) : activeModule === 'fm' ? (
        <FmLab
          sourceId={sourceId}
          onSelectSource={(id) => setSourceId(id)}
          singleToneFreqHz={singleToneFreqHz}
          onSingleToneFreqChange={setSingleToneFreqHz}
          customLabel={customSignal?.meta.label}
          onCustomSignalLoaded={(sig) => {
            setCustomSignal(sig);
            setSourceId('custom');
          }}
          angleModParams={effectiveAngleModParams}
          onAngleModParamsChange={setAngleModParams}
          angleDemodParams={effectiveAngleDemodParams}
          onAngleDemodParamsChange={setAngleDemodParams}
          timeWindowMs={timeWindowMs}
          onTimeWindowMsChange={setTimeWindowMs}
          spectrumTwoSided={spectrumTwoSided}
          onSpectrumTwoSidedChange={setSpectrumTwoSided}
          dspData={dspData}
        />
      ) : activeModule === 'noise' ? (
        <NoiseLab
          section={noiseSection}
          onSectionChange={setNoiseSection}
          narrowbandParams={narrowbandParams}
          onNarrowbandParamsChange={setNarrowbandParams}
          noiseChainParams={effectiveNoiseChainParams}
          onNoiseChainParamsChange={setNoiseChainParams}
          sourceId={sourceId}
          onSelectSource={(id) => setSourceId(id)}
          singleToneFreqHz={singleToneFreqHz}
          onSingleToneFreqChange={setSingleToneFreqHz}
          customLabel={customSignal?.meta.label}
          onCustomSignalLoaded={(sig) => {
            setCustomSignal(sig);
            setSourceId('custom');
          }}
          timeWindowMs={timeWindowMs}
          onTimeWindowMsChange={setTimeWindowMs}
          dspData={dspData}
          sweepData={sweepData}
          sweepRunning={sweepRunning}
          onRunSweep={handleRunNoiseSweep}
        />
      ) : activeModule === 'superhet' ? (
        <SuperhetFdmLab
          section={superhetSection}
          onSectionChange={setSuperhetSection}
          superhetParams={superhetParams}
          onSuperhetParamsChange={setSuperhetParams}
          fdmGroupParams={fdmGroupParams}
          onFdmGroupParamsChange={setFdmGroupParams}
          onRunFdmGroup={handleRunFdmGroup}
          onRunFdmSupergroup={handleRunFdmSupergroup}
          fdmRunning={fdmRunning}
          supergroupRunning={supergroupRunning}
          stereoParams={stereoParams}
          onStereoParamsChange={setStereoParams}
          qamParams={qamParams}
          onQamParamsChange={setQamParams}
          sourceId={sourceId}
          onSelectSource={(id) => setSourceId(id)}
          singleToneFreqHz={singleToneFreqHz}
          onSingleToneFreqChange={setSingleToneFreqHz}
          customLabel={customSignal?.meta.label}
          onCustomSignalLoaded={(sig) => {
            setCustomSignal(sig);
            setSourceId('custom');
          }}
          dspData={dspData}
          fdmGroupData={fdmGroupData}
          fdmGroupAudio={fdmGroupAudio}
          fdmSupergroupData={fdmSupergroupData}
        />
      ) : (
        <DemodulationLab
          sourceId={sourceId}
          onSelectSource={(id) => setSourceId(id)}
          singleToneFreqHz={singleToneFreqHz}
          onSingleToneFreqChange={setSingleToneFreqHz}
          customLabel={customSignal?.meta.label}
          onCustomSignalLoaded={(sig) => {
            setCustomSignal(sig);
            setSourceId('custom');
          }}
          modParams={modParams}
          onModParamsChange={setModParams}
          demodParams={demodParams}
          onDemodParamsChange={setDemodParams}
          timeWindowMs={timeWindowMs}
          onTimeWindowMsChange={setTimeWindowMs}
          spectrumTwoSided={spectrumTwoSided}
          onSpectrumTwoSidedChange={setSpectrumTwoSided}
          dspData={dspData}
        />
      )}
    </AppShell>
  );
}

export default App;
