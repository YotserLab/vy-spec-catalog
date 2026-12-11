# Spec (generated; do not edit)

**C/C++ engine for reproducible sleep-signal research that ingests EDF/EDF+ recordings, runs epoch-based spectral and event analyses and stores cohort results in SQLite or DuckDB.**  (size L)

**Users:** researcher: Sleep or signal researcher who runs the luna CLI over sample lists or single EDFs and inspects result tables; analyst: Scientist scripting analyses through the embedded C++ library or the lunapi Python binding; pipeline_operator: Maintainer who builds and runs batch cohort jobs with workers, output databases and model files

**Scope:** EDF/EDF+ ingestion (continuous and discontinuous), channel selection, canonical signal typing and EDF output; Unified timeline with standard and annotation-derived epochs, epoch/channel-epoch masks and signal restructuring; Annotation sets loaded from .annot/.eannot files with interval, epoch-indexed and clock-time addressing; Signal processing commands: filtering, transforms, resampling, montage/reference, artifact correction and signal QC; Spectral analysis: Welch and multitaper PSD, band power, coherence and connectivity measures; Event detection: sleep spindles, slow waves, respiratory events, desaturations, HRV and arousals; Sleep staging and hypnogram summaries including POPS/HD-stats population models and manual stage labels; Statistical modeling over cohort result databases: permutation association, GLM, clustering, DPP and shuffling; Typed result output to SQLite or DuckDB tables plus the simpler per-command cache store

**Out of scope:** The lunapi Python package internals and Lunascope desktop GUI, which consume this engine but are separate repositories; EDF writing fidelity beyond preserving EDF+C/EDF+D type, header fields and signal data; Specific pretrained model weights for POPS/HD-stats; model file formats and training pipelines are upstream resources; Numerical accuracy certification of DSP internals (FFT plans, wavelet math) beyond documented command behavior; Web UI, user accounts, multi-tenancy and any hosted service; Clinical decision support or diagnostic claims; outputs are research measurements; Packaging, CI and build system details beyond how the engine is invoked; Real-time acquisition hardware drivers; the online module only emits computed results over a socket

## edf-ingestion (EDF) - EDF/EDF+ recording ingestion, channel selection and typing, internal masking of discontinuities, restructuring and EDF output.
- **Recording**: source_path, edf_type, start_time, record_duration, n_records, n_signals, is_discontinuous
- **Signal**: label, transducer_type, phys_dimension, physical_min, physical_max, digital_min, digital_max, sample_rate, canonical_type
- **SampleStore**: signal_index, samples, sample_rate, masked_intervals
- States Recording: source -> loaded -> selected -> restructured -> output
- States Signal: raw -> selected -> processed | masked
- `EDF-R01` Input is either a single EDF/EDF+ file or a tab-separated sample list whose first column names each recording file.
- `EDF-R02` A reserved-field marker identifies EDF+ files, which are classified as EDF+C when continuous or EDF+D when they contain time gaps.
- `EDF-R03` Digital samples are converted to physical units using each channel's digital and physical min/max calibration from the header.
- `EDF-R04` The sig parameter restricts loading to channels whose labels match; unknown labels produce an error instead of silently loading nothing.
- `EDF-R05` EDF+ annotation channels are separated from data channels and a dedicated time-track channel anchors clock-time alignment.
- `EDF-R06` Discontinuities in EDF+D are represented internally as masked time so that epoch grids skip non-contiguous record time.
- `EDF-R07` Restructuring on the epoch mask removes masked records and rewrites the recording as a truly discontinuous EDF+D.
- `EDF-R08` Canonical typing maps channel labels and metadata to standard signal types such as EEG, EOG, EMG, ECG and respiratory effort.
- `EDF-R09` Writing an EDF preserves the original EDF versus EDF+C/EDF+D type and does not silently convert a discontinuous file to continuous.
- `EDF-R10` An enforce-sample-rate step aligns channel sampling before analyses that require uniform sampling across channels.
- `EDF-R11` A recording that yields fewer epochs than the caller-set minimum is skipped or aborts the run depending on the require setting.
- `EDF-R12` Header commands such as rename, set-headers, set-timestamps and anonymize rewrite metadata without altering sample values.

**Stories:**
- `EDF-UC01` [P1] Researcher runs luna on a single EDF and gets header, channel and epoch summaries (EDF-R01, EDF-R02, EDF-R03)
  - Given a valid EDF file, when luna loads it, then header fields, per-channel calibration and signal count are available to commands
  - Given an EDF+ file with gaps, when it is classified, then it is treated as EDF+D with masked gap time
- `EDF-UC02` [P1] Pipeline operator processes a cohort from a sample list into one result database (EDF-R01, EDF-R11)
  - Given a sample list with N rows, when luna runs with workers, then each row is loaded as an individual and results accumulate in the output DB
  - Given a recording with too few epochs, when require is set, then that recording is skipped rather than producing empty results
- `EDF-UC03` [P2] Analyst selects and retypes channels before spectral analysis (EDF-R04, EDF-R08, EDF-R10)
  - Given sig=C3,C4, when the EDF loads, then only matching channels enter the analysis space
  - Given a channel with a nonstandard label, when canonical typing runs, then it is mapped to a standard type or left untyped
- `EDF-UC04` [P2] Operator restructures a recording after masking bad epochs and writes it back out (EDF-R06, EDF-R07, EDF-R09)
  - Given masked epochs, when restructure runs, then masked records are removed and the output stays discontinuous EDF+D
  - Given an originally continuous EDF, when it is rewritten, then it remains EDF or EDF+C rather than gaining discontinuity
- `EDF-UC05` [P3] Researcher anonymizes header metadata before sharing a recording (EDF-R12)
  - Given patient-identifying header fields, when ANON runs, then identifiers are replaced while sample data is unchanged

## annotations-timeline (ANN) - Unified timeline of epochs and masks plus annotation sets imported from .annot/.eannot files with interval, epoch and clock-time addressing.
- **AnnotationSet**: classes, aliases, source_file
- **AnnotationClass**: name, instances, variables_schema
- **AnnotationInstance**: interval, id, variables, channel
- **Epoch**: index, start, stop, duration, length, masked
- **Mask**: epoch_flags, channel_epoch_flags
- States AnnotationInstance: defined -> open -> closed | read-on
- States Epoch: unmasked -> masked
- `ANN-R01` Annotations are organized into classes; each instance occupies an interval [start, stop) and may carry arbitrary key-value variables.
- `ANN-R02` .annot files support epoch-indexed rows (e:N) that resolve against the current epoch grid.
- `ANN-R03` Interval rows accept elapsed seconds, 24-hour clock time hh:mm:ss or elapsed 0+hh:mm:ss, and clock-time forms require a valid EDF start time.
- `ANN-R04` A stop column of ... or - marks a read-on annotation that stays open until superseded or the recording ends.
- `ANN-R05` A stop column beginning with + is interpreted as a duration in seconds rather than an absolute time.
- `ANN-R06` .eannot files are epoch-indexed label streams and cannot be attached to discontinuous EDF+D recordings.
- `ANN-R07` The timeline holds one primary epoch grid shared by all epoch-based analyses, and hypnogram-style outputs require standard non-overlapping epochs.
- `ANN-R08` Standard epochs are defined by length, increment and optional offset or alignment to the first matching annotation.
- `ANN-R09` Generic epochs are derived from annotations anchored at midpoint, start or stop with configurable symmetric or asymmetric windows, shift and truncation.
- `ANN-R10` The epoch mask selects epochs by annotation classes with OR/AND logic, by expressions, epoch ranges, clock intervals, random draws or leading/trailing trimming.
- `ANN-R11` Mask commands can mask, unmask or force the whole mask, and masked epochs are excluded from subsequent epoch-level analyses.
- `ANN-R12` EPOCH-ANNOT loads exactly one label per epoch from a text file and can recode labels during import.
- `ANN-R13` Annotation aliases remap imported class names so downstream commands see canonical labels regardless of source naming.

**Stories:**
- `ANN-UC01` [P1] Researcher defines 30-second non-overlapping epochs over a recording (ANN-R07, ANN-R08)
  - Given an EDF, when EPOCH runs with len=30 inc=30, then a standard epoch grid covers the recording
  - Given generic overlapping annotations as epochs, when a hypnogram summary runs, then it is not computed on the non-standard grid
- `ANN-UC02` [P1] Analyst loads scorer annotations from an .annot file with mixed time formats (ANN-R01, ANN-R03, ANN-R04, ANN-R05)
  - Given rows mixing e:N epochs, hh:mm:ss intervals and +duration stops, when the file loads, then each becomes an interval instance with its variables
  - Given a read-on row with stop ..., when loaded, then the instance stays open until the next event
- `ANN-UC03` [P2] Operator masks wake and artifact epochs before spectral analysis (ANN-R10, ANN-R11)
  - Given stage annotations, when MASK if=W runs, then wake epochs are masked and excluded from epoch analyses
  - Given mask-expr on a variable, when applied, then only epochs satisfying the expression remain unmasked
- `ANN-UC04` [P2] Researcher attaches per-epoch staging labels from an external file (ANN-R12)
  - Given a file with one label per epoch, when EPOCH-ANNOT loads it, then each epoch carries the mapped stage annotation
  - Given recode rules, when labels load, then source names are renamed to canonical stage labels
- `ANN-UC05` [P3] Pipeline builds generic epochs around detected spindle events (ANN-R09)
  - Given spindle annotations, when EPOCH annot=SP midpoint w=0.5 runs, then one generic epoch per spindle centered on its midpoint is created

## signal-processing (DSP) - Per-signal transforms, filtering, resampling, re-referencing, artifact correction and multi-channel decomposition applied before analysis commands.
- **Signal**: label, samples, sample_rate, physical_units, canonical_type, mask
- **FilterSpec**: type, order, frequencies, window, coefficients
- **CorrectorChannel**: label, samples, role
- States Signal: raw -> selected -> filtered -> transformed -> corrected | masked
- States FilterSpec: designed -> applied | stored
- `DSP-R01` FILTER designs and applies FIR or IIR filters (low/high/band pass and stop) with selectable windowing, and filter specs can be saved and reused.
- `DSP-R02` Resampling commands enforce a target sample rate across channels before analyses that assume uniform sampling.
- `DSP-R03` Reference commands re-reference signals to a montage such as average or linked ears, and dereference restores the original derivation.
- `DSP-R04` Pointwise transforms cover unit conversion (uV/mV), scaling, log, shift, polarity flip, rectify, zero-crossing and moving-average.
- `DSP-R05` Robust normalization and signal scrambling are available as preprocessing steps before statistics or model fitting.
- `DSP-R06` Artifact correction supports regression-based template removal against corrector channels and EMD-based component removal above a correlation threshold.
- `DSP-R07` SUPPRESS-ECG detects cardiac peaks on an ECG channel and removes the cardiac component from target EEG channels, optionally masking epochs with invalid heart-rate estimates.
- `DSP-R08` LINE-DENOISE removes power-line noise at specified frequencies with configurable noise-band widths, optionally run separately within each epoch.
- `DSP-R09` Artifact QC scores channels per domain (EEG, EOG, EMG, ECG, respiratory, SpO2) using SNR, flatline, clipping and jump heuristics and can emit QC annotations.
- `DSP-R10` Channel-epoch outlier masking flags bad channel-segment combinations without discarding whole epochs.
- `DSP-R11` Multi-channel decomposition commands (ICA, SVD, GED and projection) reduce dimensionality before downstream analysis.
- `DSP-R12` EDF-MINUS subtracts one recording's signals from another aligned on the timeline for within-subject comparisons.

**Stories:**
- `DSP-UC01` [P1] Researcher band-pass filters EEG channels before spindle detection (DSP-R01, DSP-R02)
  - Given a filter spec for 0.5-30 Hz, when FILTER runs, then each selected channel is filtered at its own sample rate
  - Given channels with different sample rates, when resample runs first, then downstream commands see uniform sampling
- `DSP-UC02` [P1] Analyst removes EOG contamination from EEG using regression correction (DSP-R06, DSP-R03)
  - Given EOG corrector channels, when ALTER corr runs, then the template component is regressed out of the target EEG
  - Given an EMD mode, when components correlate above threshold with the corrector, then those components are removed
- `DSP-UC03` [P2] Operator cleans line noise and cardiac artifact from a full night recording (DSP-R07, DSP-R08)
  - Given 50/60 Hz line noise, when LINE-DENOISE runs, then narrow bands around the target frequencies are suppressed per epoch
  - Given an ECG channel, when SUPPRESS-ECG runs, then EEG channels lose the cardiac component and bad epochs can be masked
- `DSP-UC04` [P2] Researcher flags noisy channel-segments before cohort statistics (DSP-R09, DSP-R10)
  - Given respiratory channels, when QC runs, then per-domain quality annotations mark bad windows
  - Given a single bad channel in one epoch, when CHEP-MASK runs, then only that channel-epoch is flagged
- `DSP-UC05` [P3] Analyst decomposes multi-channel EEG into independent components (DSP-R11)
  - Given a 6-channel EEG montage, when ICA runs, then independent components replace the raw channels for inspection

## spectral-analysis (SPC) - Spectral estimation over epochs and intervals using Welch, multitaper and IRASA methods plus band power, aperiodic fitting and connectivity measures.
- **Spectrum**: frequencies, power, method, window, segment_length
- **BandPower**: band, power, relative_power, epoch
- **Coherence**: channel_pair, frequencies, magnitude, phase
- `SPC-R01` PSD uses Welch's method by default with a Tukey(50%) window and configurable segment length, overlap and maximum frequency.
- `SPC-R02` Welch segments can be aggregated by mean or median; the POPS pipeline defaults to median aggregation.
- `SPC-R03` Spectral estimation supports Hann, Hamming, Tukey and no-window options plus optional adjacent-bin averaging and dB scaling.
- `SPC-R04` Per-epoch band power restricts each epoch's spectrum to named frequency bands and reports absolute and relative power.
- `SPC-R05` Aperiodic 1/f fitting uses robust iterative peak rejection over specified frequency ranges and reports offset, exponent and fit quality.
- `SPC-R06` MTM provides multitaper spectral estimates as an alternative to Welch for finer frequency resolution.
- `SPC-R07` IRASA separates fractal from oscillatory power by resampling the signal irregularly and comparing the resulting spectra.
- `SPC-R08` Spectral peak detection flags narrowband artifacts such as line noise on top of the estimated spectrum.
- `SPC-R09` Connectivity commands quantify coupling between channel pairs through coherence, phase synchronization, cross-correlation, time-sync and mutual information.
- `SPC-R10` Spectrogram output writes time-frequency matrices that feed interval and dynamics analyses.
- `SPC-R11` Spectral commands honor the epoch mask so masked epochs do not contribute samples to spectra.

**Stories:**
- `SPC-UC01` [P1] Researcher computes overnight EEG power spectra per channel (SPC-R01, SPC-R03, SPC-R11)
  - Given unmasked epochs, when PSD runs, then one averaged spectrum per selected channel is stored
  - Given masked wake epochs, when PSD runs, then those epochs contribute no segments
- `SPC-UC02` [P1] Analyst extracts per-epoch delta and sigma band power for sleep staging features (SPC-R04, SPC-R02)
  - Given epoch= option, when PSD runs, then each epoch gets band-power rows for the requested bands
  - Given median aggregation, when segments are combined, then the median power per frequency bin is used
- `SPC-UC03` [P2] Researcher fits the aperiodic exponent of the EEG spectrum (SPC-R05, SPC-R08)
  - Given a spectrum with a 50 Hz line peak, when aperiodic fitting runs, then the peak is rejected and the 1/f line is fit on the remainder
  - Given multiple frequency ranges, when fitting runs, then each range reports its own offset and exponent
- `SPC-UC04` [P2] Analyst compares oscillatory versus fractal power with IRASA (SPC-R07)
  - Given a broadband signal, when IRASA runs, then oscillatory and fractal components are separated per frequency band
- `SPC-UC05` [P3] Researcher measures inter-channel coherence during sleep (SPC-R09)
  - Given two EEG channels, when COH runs, then magnitude-squared coherence per frequency is reported

## event-detection (EVT) - Detection of transient sleep and physiological events (spindles, slow waves, artifacts, desaturations, HRV, arousals) written back as annotations.
- **Detection**: event_class, channel, start, stop, amplitude, frequency, quality
- **EventAnnotation**: class_name, instances, variables
- States Detection: candidate -> core -> merged -> annotated
- `EVT-R01` SPINDLES detects spindles via band-limited continuous wavelet transform with configurable center frequency, bandwidth in cycles or FWHM and smoothing window.
- `EVT-R02` Spindle detection thresholds CWT coefficients against a local baseline window with separate multiplicative thresholds for core and non-core events.
- `EVT-R03` Candidate spindle cores must satisfy minimum and maximum duration constraints before being extended into full spindle events.
- `EVT-R04` Spindle events within a merge interval and similar frequency are collated per channel and optionally merged across channels into multi-channel spindle annotations.
- `EVT-R05` Detected spindles are written as annotation classes (default SP) with optional channel suffixes, plus per-epoch and per-spindle result tables.
- `EVT-R06` Slow-wave detection finds high-amplitude low-frequency events using relative magnitude and peak-to-peak amplitude thresholds with minimum duration.
- `EVT-R07` ARTIFACTS implements Buckelmueller-style artifact detection, flagging epochs whose robust statistics exceed thresholds and optionally masking them.
- `EVT-R08` EDGER flags likely leading and trailing artifact segments at the start and end of a recording.
- `EVT-R09` DESAT detects oxygen desaturation events from an SpO2 channel using a rolling median baseline, minimum drop, minimum duration and recovery fraction.
- `EVT-R10` DESAT flags hard artifacts for out-of-range values and spike jumps between consecutive samples, and reports time-below-percentage metrics.
- `EVT-R11` HRV computes heart-rate variability metrics from R-peak intervals detected on an ECG channel.
- `EVT-R12` Arousal and respiratory detectors emit event annotations for arousals, breaths and desaturation-linked events in the sleep context.
- `EVT-R13` Generic peak and interval utilities extract events from any signal for custom detection pipelines.

**Stories:**
- `EVT-UC01` [P1] Researcher detects sleep spindles on central EEG channels overnight (EVT-R01, EVT-R02, EVT-R03, EVT-R05)
  - Given C3/C4 EEG, when SPINDLES runs with default thresholds, then spindle annotations are written per channel
  - Given cores shorter than min duration, when detection runs, then they are discarded before merging
- `EVT-UC02` [P1] Analyst merges spindle detections across channels into multi-channel events (EVT-R04)
  - Given overlapping spindles on C3 and C4 within the merge interval, when collate-channels runs, then a single merged spindle annotation is emitted
  - Given spindles differing in frequency beyond the criterion, when collating, then they remain separate events
- `EVT-UC03` [P2] Operator flags artifact-contaminated epochs before cohort analysis (EVT-R07, EVT-R08)
  - Given EEG with movement artifacts, when ARTIFACTS runs, then outlier epochs are flagged and optionally masked
  - Given artifacts at recording boundaries, when EDGER runs, then leading/trailing segments are annotated
- `EVT-UC04` [P2] Researcher scores overnight oxygen desaturations from SpO2 (EVT-R09, EVT-R10)
  - Given SpO2 on a 0-100 scale, when DESAT runs, then events are emitted where the signal drops below baseline by the configured amount for the minimum duration
  - Given SpO2 values below the low threshold or with spike jumps, when detection runs, then those samples are flagged as artifacts not events
- `EVT-UC05` [P3] Analyst computes HRV metrics from the ECG channel (EVT-R11)
  - Given an ECG channel, when HRV runs, then interval-based variability metrics are reported per epoch or recording

## statistics-models (STM) - Cohort-level statistical modeling over result databases: permutation association, regression, clustering, dynamical-process models and population sleep-staging models.
- **Dataset**: variables, individuals, strata, missing_policy
- **Model**: algorithm, parameters, weights_file, metrics
- **Statistic**: test, p_value, adjusted_p, effect
- States Model: untrained -> trained -> applied | extended
- `STM-R01` GPA runs permutation-based association tests between predictor variables, covariates and dependent variables over cohort data prepared by --gpa-prep.
- `STM-R02` GPA applies FDR (Benjamini-Hochberg) adjusted p-values by default, with optional Bonferroni, Holm and BY corrections.
- `STM-R03` GPA drops variables with too few non-missing values or too high a missing proportion unless explicit retain flags are set.
- `STM-R04` GLM fits linear models over epoch-level or individual-level variables with covariate adjustment.
- `STM-R05` DPP extracts multiscale features over trailing windows and fits dynamical-process models, optionally two-level (row-level then subject-level).
- `STM-R06` Clustering commands group individuals or epochs by feature vectors using k-means or related methods.
- `STM-R07` Shuffling and resampling utilities generate surrogate datasets for null-distribution estimation.
- `STM-R08` POPS trains LightGBM sleep-staging models from feature specifications and can extend an existing compatible model with additional boosting rounds.
- `STM-R09` POPS optionally applies elapsed-sleep and NREM priors and supports SOAP-style sequential probability updates.
- `STM-R10` HD-stats builds PCA models over hypnogram and spectral features for population-level sleep phenotyping.
- `STM-R11` EVAL-STAGES scores predicted staging against a reference hypnogram with per-class accuracy metrics.
- `STM-R12` SIMUL and SIGGEN generate synthetic signals with configurable spectral properties for pipeline testing.

**Stories:**
- `STM-UC01` [P1] Researcher tests whether spindle density associates with age across a cohort (STM-R01, STM-R02, STM-R03)
  - Given cohort variables prepared by --gpa-prep, when GPA runs with X=predictors Z=covariates, then permutation p-values and FDR-adjusted values are reported per dependent variable
  - Given a variable with mostly missing values, when GPA loads data, then it is dropped unless retain flags are set
- `STM-UC02` [P1] Analyst trains a POPS sleep-staging model and applies it to new recordings (STM-R08, STM-R09)
  - Given a feature spec and training data, when POPS train runs, then a LightGBM model file is written
  - Given continue-model, when training resumes, then only the specified number of additional boosting rounds are fit on the compatible setup
- `STM-UC03` [P2] Researcher evaluates staging accuracy against expert scores (STM-R11)
  - Given predicted and reference stage annotations, when EVAL-STAGES runs, then per-class agreement metrics are reported
- `STM-UC04` [P2] Analyst clusters individuals by sleep architecture features (STM-R06)
  - Given per-individual hypnogram features, when clustering runs, then individuals are assigned to groups by feature similarity
- `STM-UC05` [P3] Developer validates the pipeline on synthetic signals (STM-R12)
  - Given a target spectrum, when SIGGEN runs, then a synthetic signal with those spectral properties is generated for testing

## sleep-staging (STG) - Sleep-stage representation, hypnogram summaries, re-basing between epoch lengths and population/model-based staging including POPS, HD-stats and SOAP.
- **Hypnogram**: epochs, stages, transitions, cycles
- **SleepStage**: code, label, duration
- **StagingAnnotation**: class_name, per_epoch_labels, source
- States SleepStage: W -> N1 -> N2 -> N3 | R | L | unknown
- States StagingAnnotation: imported -> mapped -> applied | predicted
- `STG-R01` STAGE converts per-epoch annotations into canonical stages W, N1 through N4, R, L and unknown using configurable label mappings.
- `STG-R02` Hypnogram summaries require standard non-overlapping epochs; generic or overlapping epoch grids are not valid input.
- `STG-R03` HYPNO reports macro-architecture per individual: total sleep time, stage percentages, sleep cycles, transitions and NREM/REM dynamics.
- `STG-R04` Transition strata summarize metrics in windows before and after stage changes and around lights-on/off markers.
- `STG-R05` REBASE translates staging between epoch lengths by applying configured mapping rules across the new grid.
- `STG-R06` PLACE localizes staged epochs back onto the EDF timeline after restructuring or re-epoching.
- `STG-R07` Observed staging annotations are authoritative; model predictions are only used where observed staging is not trusted unless ignore-obs-staging is set.
- `STG-R08` POPS predicts epoch-level sleep stages from signal features using a trained LightGBM model and can emit probabilities, SHAP values and feature importance.
- `STG-R09` SOAP refines staging probabilities through sequential single-observation accuracy updates.
- `STG-R10` EPDYN summarizes epoch-level outputs aligned to NREM cycles and ultradian dynamics.
- `STG-R11` Hypnodensity models produce a continuous sleep-depth signal rather than discrete stage labels.
- `STG-R12` Annotation labels not matching the stage mapping fall into the unknown bucket instead of failing the run.

**Stories:**
- `STG-UC01` [P1] Researcher converts scorer annotations into a canonical hypnogram and summary (STG-R01, STG-R02, STG-R03)
  - Given stage annotations with custom labels, when STAGE runs with mappings, then each epoch carries a canonical stage code
  - Given the staged hypnogram, when HYPNO runs, then total sleep time, stage percentages and cycle counts are reported
- `STG-UC02` [P1] Pipeline operator applies a trained POPS model to a cohort (STG-R07, STG-R08, STG-R09)
  - Given a POPS model file, when RUN-POPS executes, then per-epoch stage predictions are written as annotations
  - Given existing observed staging, when predictions run without ignore-obs-staging, then observed labels take precedence
- `STG-UC03` [P2] Analyst compares two staging systems epoch by epoch (STG-R12)
  - Given predicted and reference stages, when evaluation runs, then per-class agreement is reported and unmapped labels count as unknown
- `STG-UC04` [P2] Researcher studies ultradian dynamics across the night (STG-R10, STG-R04)
  - Given epoch-level features and a hypnogram, when EPDYN runs, then dynamics are summarized within NREM cycles
  - Given stage transitions, when transition strata run, then pre/post metrics are reported around each change
- `STG-UC05` [P3] Analyst re-bases 30-second staging onto a finer epoch grid (STG-R05, STG-R06)
  - Given 30 s stages, when REBASE runs to a shorter epoch, then each new epoch receives the mapped stage
  - Given a restructured recording, when PLACE runs, then staged epochs align to the new timeline

## results-storage (RES) - Cohort result persistence in SQLite or DuckDB databases, per-command cache tables, sample-list handling, parallel workers and table/console output.
- **ResultDatabase**: filename, format, tables, index_state
- **Variable**: name, command, label, value_type
- **DataPoint**: individual, command, variable, strata, timepoint, value
- **CacheTable**: name, key, rows
- States ResultDatabase: created -> writing -> indexed -> closed
- `RES-R01` The -o option writes one output database per run; DuckDB builds write typed DuckDB tables by default while SQLite builds write SQLite, and -a appends keeping the existing file format.
- `RES-R02` The analysis schema stores factors, levels, strata, variables, individuals, commands, timepoints and datapoints linking each value to individual, command, variable, strata and timepoint.
- `RES-R03` Command outputs are stored as named variables tagged by command so downstream statistics commands query results by variable name.
- `RES-R04` The sstore cache keeps simple base, epochs and intervals tables keyed by channel and variable id for fast per-command lookups.
- `RES-R05` Sample lists are tab-separated files where the first column names the recording and additional columns become per-individual variables.
- `RES-R06` Positional row ranges and id= filters select which sample-list records are processed in a run.
- `RES-R07` workers=N parallelizes sample-list processing with each worker handling disjoint rows and results accumulating in the shared output database.
- `RES-R08` Table and verbose command modes print structured output to console or stdout files while variable definitions document the emitted columns.
- `RES-R09` WRITE-LSF and WRITE export results in interchange formats for external tools.
- `RES-R10` Cached intermediates such as spindle peaks and masks are stored under named cache keys and reused by later commands.
- `RES-R11` The output database drops its index while writing for speed and rebuilds it after the run completes.
- `RES-R12` Database open or write failures halt the run with an error rather than silently dropping results.

**Stories:**
- `RES-UC01` [P1] Researcher runs a command script over a cohort and queries the result database (RES-R01, RES-R02, RES-R03)
  - Given -o out.db and a sample list, when commands run, then one datapoint row per (individual, command, variable, timepoint) is stored
  - Given a DuckDB-enabled build, when -o is used, then typed DuckDB tables are written unless --sqlite is passed
- `RES-UC02` [P1] Operator runs a large cohort in parallel with row selection (RES-R05, RES-R06, RES-R07)
  - Given a sample list of 500 rows, when workers=8 n1 n2 selects a range, then only those rows are processed across workers
  - Given id= filters, when the list loads, then only matching identifiers are processed
- `RES-UC03` [P2] Analyst reuses cached spindle detections across commands (RES-R10, RES-R04)
  - Given a spindle cache from an earlier command, when a later command requests the same cache key, then stored peaks are reused instead of recomputed
- `RES-UC04` [P2] Researcher inspects command outputs as console tables (RES-R08)
  - Given a command with table output, when it runs, then rows and variables are printed in aligned tables with documented columns
- `RES-UC05` [P3] Pipeline exports results for external statistical tools (RES-R09)
  - Given a populated result database, when WRITE runs, then results are exported in the interchange format

## Non-functional
- `NF01` Cohort runs iterate a tab-separated sample list and process each recording independently, with a workers option for parallel execution and row-range or id selection.
- `NF02` Analysis results are written transactionally into a single output database per run, using SQLite by default or typed DuckDB tables when built with the DuckDB SDK.
- `NF03` Signal data is held in memory per recording as scaled floating-point samples; very long EDFs are handled through segmentation rather than streaming guarantees.
- `NF04` Every command validates its parameters against the command registry before execution and reports unknown commands or malformed parameters to stderr with a nonzero exit.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream remnrem/luna-base at commit 4c3640d1a8e61880f90f7a16be48d0bf5679239d on branch master.
- `A02` Coverage focuses on the luna CLI engine and its C++ API surface; lunapi Python sources in this repository are treated as bindings over the same result tables.
- `A03` EDF+D gap handling, annotation clock-time semantics and model-training workflows are described at command level; numerical internals are summarized abstractly.
- `A04` Permissions are minimal because the tool is a local CLI/library with no authentication model; actors represent usage roles rather than enforced access control.

## Constraints
- **team**: remnrem (luna-base author) and sleep-research contributors
- **deadline**: na: research tool with continuous releases
- **budget_monthly**: na: local CLI/library; no hosted service
- **infra_allowed**: ['C/C++ Makefile build', 'SQLite output database', 'optional DuckDB SDK backend', 'optional FFTW, LightGBM and ONNX Runtime build backends', 'single-machine batch execution']
- **infra_forbidden**: ['network service as core runtime', 'mandatory cloud storage', 'GUI as core dependency']

## Technical plan
- **core**: C++ engine built with Makefile; modules under edf/, dsp/, spectral/, staging/, stats/, timeline/, sstore/
- **api**: lunapi C API with Python bindings exposing the same commands and result tables
- **database**: SQLite output database by default; optional typed DuckDB tables when built with the DuckDB SDK
- **compute**: optional FFTW, LightGBM and ONNX Runtime backends selected at build time
- **input**: EDF/EDF+ recordings plus .annot/.eannot annotation files and tab-separated sample lists
- `D01` All signals share one epoch-based unified timeline with standard and annotation-derived epochs
  - because: spectral, event, staging and statistics analyses must align on the same time grid (ANN-R01, EDF-R06)
  - rejected: independent timelines per analysis command
  - accepted_loss: signals must be restructured onto the common epoch mask before analysis
  - revisit_when: non-epoch analyses become a primary workflow
- `D02` Each run writes one output database (SQLite by default, DuckDB optionally) transactionally
  - because: cohort reproducibility needs a single queryable artifact per run (NF02, RES-R01, RES-R02)
  - rejected: per-command flat files with ad-hoc joins
  - accepted_loss: a rerun rewrites the whole output database
  - revisit_when: incremental result updates become required
- `D03` Heavy numerical backends (FFTW, LightGBM, ONNX Runtime, DuckDB) are build-time options, not runtime services
  - because: research deployments vary in available libraries; optional backends keep the core dependency-free (STM-R01)
  - rejected: mandatory external model or FFT services
  - accepted_loss: feature availability depends on build flags
  - revisit_when: a plugin runtime is introduced
- `D04` Each recording is held in memory as scaled floating-point samples, segmented when very long
  - because: EDF sizes are bounded per recording and segmentation covers long files without a streaming pipeline (NF03)
  - rejected: a streaming signal-processing pipeline
  - accepted_loss: very long EDFs require explicit segmentation
  - revisit_when: recordings exceed available memory budgets

## Data model
- **Recording**: source_path, edf_type, start_time, record_duration, n_records, n_signals, is_discontinuous
  - n_signals -> Signal (one-to-many)
  - source_file -> AnnotationSet (one-to-many)
- **Signal**: label, transducer_type, phys_dimension, physical_min, physical_max, digital_min, digital_max, sample_rate, canonical_type, samples, physical_units, mask
  - signal_index -> SampleStore (one-to-many)
  - n_signals -> Recording (many-to-one)
  - label -> CorrectorChannel (one-to-one)
  - mask -> Epoch (many-to-many)
- **SampleStore**: signal_index, samples, sample_rate, masked_intervals
  - signal_index -> Signal (many-to-one)
  - masked_intervals -> Epoch (many-to-many)
- **AnnotationSet**: classes, aliases, source_file
  - classes -> AnnotationClass (one-to-many)
  - source_file -> Recording (many-to-one)
- **AnnotationClass**: name, instances, variables_schema
  - instances -> AnnotationInstance (one-to-many)
- **AnnotationInstance**: interval, id, variables, channel
  - channel -> AnnotationClass (many-to-one)
  - interval -> Epoch (many-to-one)
- **Epoch**: index, start, stop, duration, length, masked
  - index -> Mask (one-to-one)
- **Mask**: epoch_flags, channel_epoch_flags
- **Detection**: event_class, channel, start, stop, amplitude, frequency, quality
  - start -> Epoch (many-to-one)
  - event_class -> EventAnnotation (many-to-one)
  - channel -> Signal (many-to-one)
- **EventAnnotation**: class_name, instances, variables
  - class_name -> AnnotationClass (many-to-one)
  - event_class -> Detection (one-to-many)
- **ResultDatabase**: filename, format, tables, index_state
  - tables -> Variable (one-to-many)
  - tables -> CacheTable (one-to-many)
  - tables -> DataPoint (one-to-many)
- **Variable**: name, command, label, value_type
  - command -> ResultDatabase (many-to-one)
  - variable -> DataPoint (one-to-many)
- **DataPoint**: individual, command, variable, strata, timepoint, value
  - variable -> Variable (many-to-one)
  - command -> ResultDatabase (many-to-one)
- **CacheTable**: name, key, rows
  - name -> ResultDatabase (many-to-one)
- **FilterSpec**: type, order, frequencies, window, coefficients
  - coefficients -> Signal (many-to-one)
- **CorrectorChannel**: label, samples, role
  - label -> Signal (many-to-one)
- **Hypnogram**: epochs, stages, transitions, cycles
  - stages -> SleepStage (one-to-many)
  - epochs -> Epoch (many-to-many)
  - per_epoch_labels -> StagingAnnotation (one-to-many)
- **SleepStage**: code, label, duration
- **StagingAnnotation**: class_name, per_epoch_labels, source
  - class_name -> AnnotationClass (many-to-one)
  - per_epoch_labels -> Epoch (many-to-many)
- **Spectrum**: frequencies, power, method, window, segment_length
  - frequencies -> BandPower (one-to-many)
  - frequencies -> Coherence (one-to-many)
- **BandPower**: band, power, relative_power, epoch
  - band -> Spectrum (many-to-one)
  - epoch -> Epoch (many-to-one)
- **Coherence**: channel_pair, frequencies, magnitude, phase
  - channel_pair -> Spectrum (many-to-one)
- **Dataset**: variables, individuals, strata, missing_policy
  - variables -> Statistic (one-to-many)
  - variables -> Model (one-to-many)
- **Model**: algorithm, parameters, weights_file, metrics
  - weights_file -> Dataset (many-to-one)
- **Statistic**: test, p_value, adjusted_p, effect
  - test -> Dataset (many-to-one)

## Contracts
- Contract `cohort_batch_run` [job] edf-ingestion -> signal-processing -> spectral-analysis -> event-detection -> sleep-staging -> statistics-models (EDF-R01, EDF-R11, RES-R05, RES-R06, RES-R07, RES-R12)
  - idempotency: sample-list rows are selected by position or id filters; re-running a range recomputes the same per-individual results (RES-R05, RES-R06, NF01)
  - on_failure: a failing recording is logged and skipped while the run continues; only completed individuals land in the output database (EDF-R11, RES-R07, RES-R12)
- Contract `result_persistence` [job] results-storage -> statistics-models -> lunapi_python (RES-R01, RES-R02, RES-R03, RES-R04, RES-R10, RES-R11, RES-R12)
  - idempotency: command outputs are stored as named variables so downstream commands query results by variable name; appends keep the existing format (RES-R01, RES-R03)
  - on_failure: database open or write failures halt the run with an error rather than silently dropping results (RES-R12)
- Contract `intermediate_cache` [job] event-detection -> spectral-analysis -> signal-processing (RES-R10, EVT-R01, SPC-R01, DSP-R01)
  - idempotency: cached intermediates such as spindle peaks and masks are stored under named cache keys and reused verbatim (RES-R10)
  - on_failure: a cache miss recomputes the intermediate; cache write failures do not fail the analysis (RES-R10)
- Contract `lunapi_binding` [http] edf-ingestion -> lunapi_python (EDF-R01, RES-R03, RES-R08, ANN-R01)
  - idempotency: the C API and Python bindings invoke the same command registry, so scripted calls match CLI results (EDF-R01, RES-R08)

---
Gate status: OK
