# Whole yeast cell: model description

This document describes how the structural model shown in the viewer was built. It covers what the model contains, which data and structures it comes from, the assumptions and design decisions behind it, how it was validated, and where it is known to be wrong or incomplete. It is written for readers who want to judge the model scientifically or reuse its numbers.

**About this document.** It was written by G. Magnusson for his yeast model and viewer and is adapted here to the build this viewer shows: the paper build `20261206-f606df6-s0-v10chr` (release tag paper-yeast-v10chr), master seed 0, built with the shared wholecell pipeline from the geometry package of his run X5 (`analytic_x5_s0`). The build has 6,316 molecular types and 31.46 million placed units (2.30 million of them tRNAs): 30.98 million packed and 0.48 million in the pre-placed structures of section 6. Numbers are measured on this build: its inventory, pre-placement, packing and validation files, and the yeast engine's own validation scripts run unchanged on it (`data/derived/yeast_v10chr_validation`). Where a quantity was not measured on this build, it is described qualitatively or left out. Literature values are cited as such.

This build differs from Magnusson's model in these places: the share of each homo-oligomer and AlphaFold homodimer, and the acceptance of AlphaFold heterodimers, follow size-exclusion chromatography with mass spectrometry (SEC-MS; section 5.2); compartment weights come from the pipeline's localisation framework, which re-implements the rules of section 4 (section 4); the organisation layer of section 8.4 is switched off; complexes, structures and packing follow rules shared with the pipeline's human cell (one copy rule for all complexes, full-length AlphaFold models with disordered segments as coarse blobs, one packer preset; sections 5 and 8); and the chromatin is placed as DNA-constrained nucleosome chains with linker DNA and the linker histone Hho1, relaxed on a GPU (section 6.3). This viewer is not Magnusson's viewer: it has no in-browser box simulation (section 14), and of the procedural content of section 7 it draws only the lipids.

File paths such as `pipeline/…`, `scripts/…` and `validation/…` are files of Magnusson's yeast engine, vendored in the wholecell repository under `plugins/yeast/engine/` (section 13); `work/…` is the engine's output folder, `engine/work/` in a build folder. The input tables under `pipeline/data/` are not in the repository but deposited or fetched (section 13).

## 1. What the model is

- **The cell.** One haploid *Saccharomyces cerevisiae* cell (strain BY4741 / S288C background) growing exponentially in rich glucose medium (YPD). The cell is unbudded, and the microtubules and chromatin are arranged as in G1. Its size and protein content are those of one G1 cell with one genome, not of the average cell of a growing culture (section 2.1).
- **What a molecule is.** Every macromolecule is an individual copy of an experimental (PDB) or predicted (AlphaFold DB) structure. It is drawn at one bead per amino-acid residue (Cα) or per nucleotide (P or C4′). Disordered segments are coarse blobs (section 5.1), which the viewer fills with one bead per residue.
- **How the cell was assembled.** Copy numbers come from proteomics. Compartment volumes and membrane areas come from imaging literature. The organelles are built as analytic geometry, and molecules are packed into them with residue-level collision checks.
- **What it is not:**
  - **Not a dynamic or physical simulation.** There are no forces, no diffusion and no binding equilibria. Except where stated below, molecules are placed at random positions and orientations by random sequential addition. A snapshot from a real cell would show interaction-driven clustering that the model lacks.
  - **Not a reconstruction of a particular cell.** The organelle volumes and areas are taken from measurements, but their shapes and positions are a plausible arrangement, not a tomogram.
- **Lineage.** The approach follows the cellPACK-style whole-cell models of *Mycoplasma genitalium* (Maritan *et al.* 2022). The visual style follows David Goodsell.

## 2. Composition

### 2.1 Proteins

- **Abundances:** PaxDb integrated whole-organism dataset for *S. cerevisiae* (taxon 4932), in ppm, matched to UniProt by ORF.
- **Scaling to the G1 cell, per protein:** PaxDb describes the average cell of a culture (42 µm³). Proteins scale with cell size each in their own way: Lanz *et al.* 2024 (Nat Struct Mol Biol 31:1859, Table S3, G1-arrested cells in glucose) give per protein the slope of log concentration against log volume (0 for a constant concentration, −1 for a constant amount per cell, as for histones). Each protein's concentration is weighted by (34/42)^slope before the protein total is set; 3,853 proteins whose three experiments agree (standard error ≤ 0.15) use their own slope, the others the median (−0.05). 98% of proteins move by 0.86–1.14×; H2B (HTB2) by 1.22×, Pma1 1.10×, ribosome-biogenesis factors by 1.06–1.10× (they are more concentrated in small cells). Lanz's cells were in synthetic medium and larger than a G1 daughter.
- **Absolute scale:** ppm values are scaled so that the proteins weigh 3.5 pg (the protein mass of the inventory). With the abundance-weighted mean mass of 38.7 kDa this is 5.45 × 10⁷ protein molecules. The placed protein mass is 3.49 pg; with the rRNA of ribosomes and pre-ribosomes (0.64 pg) and other nucleic acids in the placed structures, the placed macromolecular mass is 4.14 pg.
  - **Why not the bulk value:** bulk measurements give 4–5 pg (Carroll *et al.* 2011) and 6 pg (Sherman 2002) per haploid cell. Those are averages over a growing culture, which includes budded cells with up to two genomes. The model cell is one unbudded G1 cell with one genome, a fixed number of pores and one spindle pole body.
  - **Anchors (`validation/anchors.py`):** structures counted per cell say how much protein this cell holds. Scaling the core histones to what one genome's nucleosomes need implies about 3.7–3.9 pg; scaling the scaffold and FG nucleoporins to the pores implies 2.5–3.1 pg (93 or 117 pores). 3.5 pg lies between the two.
  - **Ribosomes:** the ribosomal proteins keep their PaxDb copies (16% of the protein mass), and the mature 80S count follows the copy rule of all complexes (section 5.2), the median of its measured subunits: 210,960. Of these, 204,198 are placed in the cytosol, 11,100 per µm³ (18.4 µM), 0.80 times the density counted by cryo-ET: about 14,000 per µm³ of cytoplasm (23 µM; Delarue *et al.* 2018, W303 in SCD) and 14,517 ± 3,193 per µm³ of cytosol with organelles subtracted (Goetz *et al.* 2025, preprint). Magnusson's model instead scales the ribosomal proteins (and Asc1) together to the cryo-ET density. Other counts: about 200,000 per average cell from rRNA (Warner 1999), 187,000 ± 56,000 (von der Haar 2008, total RNA from six older studies), about 220,000 in a G1 cell by serial-section EM (Yamaguchi *et al.* 2011, abstract only), about 3 × 10⁵ from a growth law for YPD (Kostinski & Reuveni 2021). Proteomics of fast-growing yeast puts ribosomal proteins at 28–32% of protein mass (section 11), which at this protein total would need about 460,000 ribosomes; that is not followed. Free ribosomal proteins (copies not in ribosomes or pre-ribosomes) are 2.7% of the protein mass counted over all RPL/RPS genes (0.094 pg), 2.3% counted over the genes of the 80S subunits.
  - **At 3.5 pg:** core histones are 0.95 times the nucleosomes' need (median of four; H3 0.71, H2B 1.48), nucleoporins 1.40 times the need of 93 pores.
  - **Concentration:** the whole-cell protein concentration (protein over the 34 µm³ cell volume) is 103 mg/mL, near the 100 mg/mL commonly used (Ohsawa *et al.* 2026 and references there), above a recent Bradford-based 71 mg/mL (Kunzi *et al.* 2026, preprint).
- **Why not Ho *et al.*:** the unified total of Ho, Baryshnikova and Brown (2018), 4.2 × 10⁷ molecules, comes to only 2.7 pg of protein, too little to fill the cytosol to its measured density.
- **Uncertainty:**
  - PaxDb integrated values are not specific to BY4741 in YPD. Per-protein uncertainty is roughly 2-fold.
  - The absolute total is still the largest single uncertainty: the anchors span 2.5–3.9 pg, and bulk measurements of average cells 4–6 pg.
- **Proteins this cell does not have (`inventory.NOT_IN_THIS_CELL`):** PaxDb mixes strains, media and stages. Curated lists set 73 proteins to zero before scaling: the genes deleted in BY4741 (His3, Leu2, Met17, Ura3), α-specific proteins in this MATa cell (8), meiosis and sporulation proteins (42), glucose-repressed proteins (11: Gal1, Pck1, Mls1, Icl1, Cyc7 and others) and proteins degraded before G1 (8: Mcd1, Cdc5, Sgo1, Pds1, mitotic cyclins). Together 0.27% of the abundance signal. The lists treat a symptom; a condition-matched abundance set would replace the last three.

### 2.2 Nucleic acids and fixed counts

| Component | Copies | Basis |
|---|---|---|
| 80S ribosomes | 210,960 mature | The median of the measured r-protein copies left after the pre-ribosomes (sections 2.1, 5.2); 204,198 are placed in the cytosol (18.4 µM) |
| Pre-ribosomes | 24,400 | Copy rule of all complexes applied to each stage's subunits (section 5.2) |
| tRNA | 2.31 × 10⁶ | 3.3 × 10⁶ per average cell (assumption, literature order of magnitude) × 0.7, the size of this cell relative to the average cell: about 11 per ribosome; split over 42 isoacceptors by tRNA gene copies (Percudani *et al.* 1997; section 6.5) |
| mRNA | 44,946 inferred | As many as carry the measured share of ribosomes (0.835 of cytosolic ribosomes on mRNAs: Arava *et al.* 2003, 85 ± 5% in YPD; Metzl-Raz *et al.* 2017, 0.82 in SC) at the measured load (Arava *et al.* 2003 Table S3, averaged over translated molecules: 0.468 ribosomes per 100 nt of ORF, 5.35 per mRNA) and occupancy (77.3% of molecules on ribosomes); genes' shares from Pelechano *et al.* 2010. That is 55,500 per average cell, against direct totals of about 60,000 (Zenklusen *et al.* 2008, an older count rescaled by smFISH) and 36,139 (Miura *et al.* 2008), which are tests, not inputs |
| Nucleosomes | 69,714 in the inventory; 68,753 placed | 64,487 measured dyads on the chromosome arms (section 6.3), of which 63,526 remain after RNA polymerase II and replication origins evict theirs, plus 5,227 on the nucleosomal rDNA (section 6.6) |
| Nuclear pore complexes | 93 | 10.8 per µm² of nuclear surface (assumption). Inside the G1 range of Winey *et al.* 1997 (Table 1: 10 G1 nuclei with 86 ± 16 pores, 65–113, 11.7 per µm²; 117 as the mean over the cell cycle) |

Because the ribosome count follows the ribosomal-protein abundances, it inherits the uncertainty in the proteome total (section 2.1 for the measurements).

### 2.3 Not included

- **Small molecules and ions:** metabolites, free amino acids, nucleotides, ions and water.
- **Storage carbohydrates:** glycogen and trehalose.
- **Polyphosphate.**
- **Proteins without a structure:** 2,068 copies have no usable structure and are not packed (copy ledger).
- **Transmembrane proteins annotated only to soluble compartments:** 12,613 copies (see 4.3).
- **Proteins this cell does not have:** section 2.1.

Lipids are drawn in the viewer but generated procedurally (section 7). The cell-wall polysaccharides and vacuolar polyphosphate of Magnusson's viewer are not drawn in this viewer.

## 3. Geometry

### 3.1 Volumes

The cell is 34 µm³ with a 110 nm cell wall, the lower bound of 110–200 nm (Orlean 2012). Its outline, nucleus and vacuole are real segmented shapes; the vacuole is one compact segmented vacuole, as soft X-ray tomography of G1 cells suggests (section 3.3).

**Cell volume.** The mean log-phase volume is 42 µm³ (Jorgensen *et al.* 2002). With 3.5 pg of protein (section 2.1) and the fractions below, 34 µm³ is the volume at which the cytosol keeps the macromolecular density assumed by the crowding and diffusion calibration of section 14.5. It lies between the culture mean (42 µm³) and unbudded G1 cells of the same strain and medium by soft X-ray tomography (24.9 µm³; Chen *et al.* 2025). The measurements do not agree on it: the dry-mass density of the cytoplasm (section 10.3) alone would put the cell at 36–38 µm³, while the ribosome concentration by cryo-ET (23 µM, against 18.4 µM of cytosolic ribosomes here; section 2.1) would need a smaller cell. The volume is a choice inside that range, not a measurement.

Organelle volume fractions:
- **Nucleus, vacuole and lipid droplets:** set against segmented cryo-FIB/SEM cells (EMPIAR-11416; Dumoux *et al.* 2023; section 3.3) and the literature:
  - **Nucleus 7%.** The nucleus-to-cell ratio is constant across cell sizes at about 7% (fluorescence; Jorgensen *et al.* 2007). Soft X-ray tomography of unbudded G1 BY4741 in YPD gives 5.9 ± 1.3% (Chen *et al.* 2025) and 5.3–6.3% in control strains (Ohsawa *et al.* 2026, a preprint); the two segmented nuclei are 8.0% and 9.7% of their cells (both from cells cut by the edge of the imaged volume, which biases the fraction up); serial-section EM gives 10.5% (Yamaguchi *et al.* 2011). The nucleus is 2.0 µm³ inside the inner membrane. The nucleolus is 20% of the nucleus (Uchida *et al.* 2011).
  - **Vacuole 17.2%.** Chen *et al.* 2025 (Mol Biol Cell 36:ar132): 17.2 ± 6.0% in 287 unbudded G1 cells of BY4741 in YPD by soft X-ray tomography, the measurement matched in strain, medium and stage. The five segmented cells give 6–13% (a lower bound: the segmentation misses faint vacuoles), an older soft X-ray study 7% (Uchida *et al.* 2011), fluorescence 25% (Joyner *et al.* 2016).
  - **Lipid droplets 0.3%.** The 14 segmented droplets of the cell whose outline is used (the five cells range 0.3–0.8%, from the depositors' hand-corrected labels); soft X-ray tomography gave 1%.
- **Mitochondria 3%.** Measurements span 1.7% (serial-section EM; Yamaguchi *et al.* 2011) to 4.77% (3D fluorescence in glucose; Di Bartolomeo *et al.* 2020 PNAS 117:7524; CEN.PK in minimal medium, and diffraction inflates 300 nm tubules); soft X-ray tomography gave 1% (Uchida *et al.* 2011). With less volume the requested matrix protein does not fit. 3% is where the requested matrix protein reaches 1.1× the cytosol's density, the ratio of soft X-ray absorption of mitochondria to cytosol (Chen *et al.* 2025): a fit to that ratio, inside the measured range. In this build the placed matrix macromolecular density is 1.12 times the cytosol's (pipeline density check, section 10.1).
- **Golgi, endosomes and peroxisomes:** 1% together (assumption).
- **Cortical ER:** covers 48% of the plasma membrane (Wolf *et al.* 2012).

Measured on the final geometry (Monte Carlo volumes, 2 million points; `geometry/measures.json` of the build):

| Compartment | Volume (µm³) | Share of cell |
|---|---|---|
| Cytosol | 18.42 | 54.2% |
| Cell wall (glucan 3.65, mannan 1.81) | 5.46 | 16.1% |
| Vacuole (1 compartment) | 5.85 | 17.2% |
| Nucleoplasm | 1.56 | 4.6% |
| Nucleolus | 0.47 | 1.4% |
| Mitochondrial matrix | 0.79 | 2.3% |
| Mitochondrial intermembrane space (incl. crista lumen) | 0.18 | 0.5% |
| ER lumen: cortical ER | 0.45 | 1.3% |
| ER lumen: perinuclear space | 0.30 | 0.9% |
| Lipid droplets (14) | 0.11 | 0.3% |
| Golgi / endosomes | 0.28 | 0.8% |
| Peroxisomes | 0.06 | 0.2% |
| **Total** (incl. 0.03 µm³ of pore channels) | **33.95** | |

The tile measures used for packing differ from these by up to 0.02 µm³ (cytosol 18.40, vacuole 5.83, matrix 0.80 µm³). The viewer's About panel gives 31.4 µm³: that is the summed volume of the packing regions, i.e. the cell without the part of the wall more than 60 nm below the outer surface (which holds no proteins), the lipid droplets and the pore channels, not the volume of the cell.

### 3.2 Membranes

Membrane mid-surface areas, measured on the final geometry:

| Membrane | Area (µm²) |
|---|---|
| Plasma membrane (with furrows and invaginations) | 47.3 |
| ER (cortical sheets) | 46.5 |
| Nuclear envelope (both membranes) | 17.7 |
| Mitochondrial inner membrane (boundary membrane and cristae) | 13.6 |
| Mitochondrial outer membrane | 12.0 |
| Vacuole | 16.2 |
| Golgi / endosomes | 8.7 |
| Peroxisomes | 1.3 |

The internal membranes total 116 µm²: the compact vacuole has much less membrane than the lobed vacuoles of the segmented cells, and the mitochondria have short cristae (section 3.3).

**Plasma-membrane invaginations** (`cell3d.py`, primitive `T_SLOT`). The plasma membrane is otherwise a fixed depth under the outer surface; these pockets are added to it by a smooth union (rim radius about 8 nm), and their lumen counts as cell wall.
- **Eisosome furrows (MCC):** 22 (of 30 tried; they keep 300 nm apart), lengths drawn from 300 ± 50 nm, 50 nm deep (Strádalová *et al.* 2009; Karotki *et al.* 2011: about 30 per cell). The cross-section is a U whose bottom is a half-cylinder with the membrane radius of the native Pil1/Lsp1 coat (10.2 nm midplane, 31 nm coat; in situ 30–60 nm, Bharat *et al.* 2018). The coat is in section 6.8.
- **Endocytic invaginations:** one per actin patch (28). Each is a tube with a rounded tip, 24 nm wide at the membrane midplane: the measured tip radius of curvature is 11.6 ± 2.6 nm (Kukulski *et al.* 2012 data in Picco *et al.* 2018), and an Rvs161/167 BAR sleeve holds a tube of about this radius open against turgor in the axisymmetric membrane model of the endocytosis sub-project (Rvs makes 18–20 nm tubules in vitro; Youn *et al.* 2010). Depth 0–100 nm, drawn uniformly because the patches are at random stages and invaginations reach about 100 nm at scission. On these narrow tubes only part of the coat fits (Rvs161/167 273 of 586, Sla1 1,189 of 1,302). The deepest invagination is 99.7 nm.
- **Sites:** where there is no cortical ER, the membrane normal is within 8° of radial, and the nucleus and vacuole are clear. Furrows run in random directions in the membrane plane.

**Bud scar** (`cell3d.py`, primitive `T_TORUS`). The model cell is taken to be a mother that has budded once (assumption), so it carries one bud scar: the chitin ring left on the mother's wall by cytokinesis.
- **Shape:** a ring 1.0 µm across (AFM: about 1 µm; Pillet *et al.* 2014), modelled as a torus whose tube (radius 50 nm) is centred on the outer surface, so the rim stands 50 nm proud of it (the height is an assumption). The torus is lowered by the surface's sag under the ring, and it is joined to the outer surface only by a smooth union (30 nm), so the plasma membrane and the wall layers under it keep their depths. The AFM profile's convex centre and the depression inside the rim are not modelled.
- **Chitin:** in Magnusson's viewer the rim is filled with procedural chitin microfibrils (section 7); this viewer shows the ring in the cell surface only.
- **Birth scar:** not modelled. A daughter's birth scar has no chitin rim and is only a faint feature of the surface.

### 3.3 Organelle shapes

**A composite of real cells.** The cell outline, the nucleus and the lipid droplets are real shapes from a cryo-plasma FIB/SEM volume of plunge-frozen log-phase yeast (EMPIAR-11416; Dumoux *et al.* 2023), segmented into meshes by a separate pipeline (Cellpose plus manual curation). The vacuole is a real segmented shape too, but from another cell of the same data set (below):
- **Outline and lipid droplets:** cell 08, the only segmented cell not cut by the edge of the imaged volume (44.2 µm³, scaled by 0.916 in length to 34 µm³). Its segmented vacuoles decide between equally good positions of the vacuole.
- **Nucleus:** cell 05's. Cell 08's nucleus was not segmented; cell 05's is one of two real ones, and the other (cell 04's) has its short axis along the milling direction of a cut cell. It is scaled to 7% of the cell volume and placed where the segmentation pipeline put cell 08's stand-in nucleus (the cell's most open region, where its unsegmented nucleus probably is), oriented along that stand-in's principal axes, and moved 118 nm from there to stay 260 nm below the outer surface.
- **Not used:** the bundle's procedural mitochondria, cortical ER and peroxisomes.

**Cleaning the meshes** (`pipeline/cellshape.py`; the meshes are in `pipeline/cell_meshes.npz`, extracted by `scripts/cell_meshes.py`):
- **Smoothing:** each part is voxelised on a 20 nm grid, closed morphologically (radius 100 nm for the outline, 60 nm for the rest), which fills grooves a curtaining stripe of the FIB data cut into the outline and some vacuoles. It is then Gaussian-smoothed (σ 50 nm outline, 40 nm nucleus, 30 nm vacuoles), which removes the mesh facets and the 50 nm slice steps.
- **One real vacuole (`cellshape.VAC_MODE = "real_lobe"`, `scripts/vacuole_template.py`).** The vacuole is one segmented vacuole of EMPIAR-11416 (cell 06, vacuole 01: 1.41 µm³, area 1.06 times that of its equal-volume sphere, z extent 1.09 times its in-plane extent, so its caps were captured), scaled to 17.2% of the cell and blended with its moment-matched ellipsoid (the slice-wise segmentation cuts flat caps on every vacuole along the milling axis; the blend rounds them and keeps the outline). Among positions that need the least carving to stay 220 nm below the outer surface and 30 nm from the nucleus, it is put nearest the centroid of cell 08's segmented vacuoles. Result: one compartment of 5.84 µm³ with 16.2 µm² of membrane (1.03 times its sphere, the G1 median), centre 640 nm from that centroid, 1.5% carved by the nucleus and the cortex, touching the nucleus (the nucleus–vacuole junction; 1.22 µm² within 45 nm of it).
  - **Why one compact vacuole** (whether other measurements can decide between one body and lobes; `validation/vacuole_surface.py`): (1) in 289 wild-type G1 cells the soft X-ray tomography of Chen *et al.* 2025 (Supplementary file S8; area = equal-volume sphere area / corrected sphericity) gives a median vacuole area of 1.03 times its sphere, 95th percentile 1.11, 0.3% above 1.5; in 488 of 490 cells it finds one vacuole object; (2) the phospholipid of isolated vacuoles, 0.51 mg per mg protein (Zinser *et al.* 1991 J Bacteriol 173:2026, Table 4) or 1/0.9 (Schneiter *et al.* 1999 J Cell Biol 146:741, Table 3), with the model's vacuolar protein (membrane and lumen) and 0.67 nm² per lipid, makes 6–14 µm² of bilayer; (3) as one body the vacuolar membrane carries about as much protein per area as the other membranes of the model, as lobes among the least (rough footprints from the library structures). Cell 08's lobes joined where they touch would have 35 µm² (2.2 times its sphere).
  - **What the FIB-SEM cells show:** all five segmented cells have fragmented vacuoles (11–38 pieces, 2.3–3.4 times the sphere area) and are 44–74 µm³, larger than unbudded G1 cells (about 25 µm³ by tomography), while single pieces are as compact as whole G1 vacuoles (1.03–1.23). Vacuoles fragment at bud emergence and fuse again (Gomes de Mesquita *et al.* 1991), so these cells most likely show a later stage; the stage of the FIB-SEM sample is not stated. Tomography at 30 nm voxels could merge lobes pressed flat against each other, so it does not exclude lobes.
  - **Alternatives in the code:** an ellipsoid with the tomography's median axis ratios (`VAC_MODE = "single"`), and cell 08's own segmented lobes (`VAC_MODE = "lobes"`). At 17% of a 34 µm³ cell the lobes collide and are carved into boxy pieces (sphericity about 0.4), far from what the tomography measures.
- **Lipid droplets:** the 14 segmented droplets are kept as volume-equivalent spheres at their positions (median radius 124 nm); 13 that overlap the vacuole or the nucleus are moved to the nearest free space. Spheres also remove the droplets' z-blur (z extent / in-plane extent 1.25).

**Distance fields.** Each cleaned surface is re-meshed (marching cubes) and the exact distance to it is computed at the grid nodes near the surface (closest triangle). Between nodes the distance is interpolated linearly, accurate to about 0.2 nm, so membranes, offsets (the 35 nm mannan layer, the 110 nm wall, the cortical-ER sheets) and protein orientations are as precise as with the analytic shapes. The fields are stored in sparse 8³-voxel bricks within a band around each surface. This viewer evaluates compartments from the same fields resampled for the browser (`geometry_G.bin`; the About panel reports how often its labels agree with the build geometry). `scripts/s2_geometry.py --sphere` builds a fully analytic cell instead.

Remaining shapes and fixed dimensions:

| Element | Shape and dimensions |
|---|---|
| Nuclear envelope | Perinuclear space 34 nm between the membrane mid-surfaces, following the real nucleus. 93 pores of 45 nm radius at the mid-plane, at least 150 nm apart, spread uniformly over the envelope area outside the nucleus–vacuole junction (section 6.10) and set along the local normal. The nucleolus is a crescent on the side facing the vacuole (20% of the nucleus; below). |
| Cortical ER | Sheets 27 nm beneath the plasma membrane, following its real shape, with a 20 nm lumen. |
| Mitochondria | Curved tubules of capsule segments 110 nm long, started 457–597 nm and kept 437–637 nm below the outer surface, 1–2 separate networks per cell with side branches. Outer diameter varies along a tubule around the measured 330–340 nm (339 ± 5 nm in glucose by live 4Pi microscopy, Egner *et al.* 2002; median 330 nm in cryo-tomograms of BY4741 in YPD, Chang *et al.* 2025). Intermembrane space 14 nm between the membrane mid-surfaces (13–16 nm in those tomograms). Short lamellar cristae with an 18 nm lumen (rim-tube radius 9 nm, chosen to fit ATP synthase dimers; section 6.7), each reaching 50–200 nm into the tubule (gamma-distributed around 85 nm; never across it) from alternating sides that turn slowly along the tubule. The crista membrane is set to 0.24 times the outer membrane (`cell3d.CRISTA_RATIO`; 0.28 measured on the YPD meshes of Chang *et al.* 2025, 0.72 in glycerol): a dry pass measures the ratio and the placed pass scales the crista density to it. Short crista-free stretches stand for nucleoid sites. |
| Other organelles | Golgi/endosome cisternae and peroxisomes are simple primitives. |

**Arrangement.** The outline and lipid droplets keep their arrangement in cell 08 (droplets in the vacuole's way are moved), and the vacuole sits where it needs the least carving, nearest the centroid of cell 08's vacuoles among such positions (640 nm from it). The nucleus sits in that cell's open region. The nucleolus faces the vacuole, and the spindle pole body, opposite the nucleolus, faces open cytoplasm; the mitochondria are tubules along the cortex. The last three are procedural.
- **Nucleolus next to the vacuole.** The nucleolus usually lies at the nuclear envelope next to the vacuole (Barbosa *et al.* 2015; Santana-Sosa *et al.* 2023), and the spindle pole body lies opposite the nucleolus (Yang *et al.* 1989). The crescent is a sphere centred beyond the envelope in the direction of the vacuole centroid, sized to 20% of the nucleus. With the nucleolus on the other side, the spindle pole body would face the large vacuole and leave no room for cytoplasmic microtubules.

**Mitochondrial sources.** Measurements of glucose-grown cells collected for the model are in `pipeline/data/validation/literature/mitochondria/`. Crista shape: "most cristae were rather sheet-like", "almost none of them spanned the mitochondria", mostly on two opposing sides of the tubule (FIB-SEM, galactose; Stoldt *et al.* 2019); glucose cells have relatively few, poorly defined cristae (Klecker & Westermann 2021). The crista density and reach were measured on the YPD meshes of EMPIAR-12534 (Chang *et al.* 2025): 24 crista patches per µm² of outer membrane, median depth 85 nm, maximum about 200 nm. Number of separate networks: median 2 per haploid cell (Seel *et al.* 2023).

**Shape statistics** of all five segmented cells (`scripts/organelle_stats.py` → `pipeline/organelle_stats.json`) were used to choose the composite's parts and to check it. The cell 08 outline is mildly non-spherical: its volume-moment semi-axes are 2.41, 2.22 and 2.00 µm.

**Known geometric deviations from EM.** Serial-section EM (Yamaguchi *et al.* 2011) gives a nucleus of 10.5% of cell volume; this model has 7%. Mitochondria are 1.7% there and 2.8% here (matrix plus intermembrane space, 0.96 µm³).

## 4. Localization

### 4.1 Source annotations

In this build the rules of this section run in the wholecell pipeline's localisation framework (preset `common`), which re-implements them with small differences: compared with Magnusson's engine on the same copies, 455 proteins differ in the set of compartments they get and single compartment weights change by up to 0.6; 44 curated weight overrides are added (nuclear silencing proteins, proteins anchored by the builders of section 6, audited cases). Rule counts quoted below are from Magnusson's engine unless stated.

**UniProt subcellular-location text** is mapped to compartments by ordered regular-expression rules. Examples:
- "nucleolus"
- "mitochondrion inner membrane"
- "endoplasmic reticulum"
- "cell cortex" → plasma membrane

Annotations are filtered by their evidence:
- **GFP data preferred:** where a location token is backed by the genome-wide GFP study of Huh *et al.* (2003), the tokens kept are the GFP-backed ones plus those with experimental evidence from a dedicated study. A paper cited as location evidence in 40 or more UniProt entries counts as high-throughput. Tokens are kept in UniProt's order, giving the bulk steady-state localization without proteomics-only calls. Examples: GPD1 keeps its cytoplasm, so it is two-thirds cytosolic; PNC1 is mostly cytosolic and nuclear with 14% in peroxisomes.
- **Proteomics-only calls dropped:** tokens supported only by two high-throughput mitochondrial proteomics papers (Sickmann 2003, Reinders 2006) are discarded. Those studies assign many abundant cytosolic enzymes to mitochondria.

**Fallbacks:**
- **GO cellular component:** used when UniProt has no location. Complex terms are skipped, except pores, ribosomes and proteasomes. If GO lists the cytosol, only cytosolic and nuclear terms are kept.
- **Cytosol:** the default for proteins with no annotation at all (605 proteins in this build).

**Curated fix:** Pil1 goes to the plasma membrane. Its UniProt location is only "lipid droplet", from an organelle proteomics screen, while GO and the eisosome structures place it in the eisosome coat (section 6.8).

### 4.2 Weights across compartments

**Measured shares (CYCLoPs).** For 2,930 proteins, the share of each compartment comes from imaging: the CYCLoPs LOC-scores of the three wild-type screens of the yeast GFP collection (Koh *et al.* 2015 G3 5:1223; fraction of cells showing the protein in each of 16 compartments, averaged over the screens).
- **Groups:** the scores set the share of each compartment group (nucleocytoplasm, ER with nuclear envelope, mitochondria, Golgi/endosomes, vacuole, peroxisomes, plasma membrane). Within a group the annotation-based rule below decides, because imaging is less reliable there: the classifier calls many abundant cytosolic enzymes "Nucleus" (ERG10, TKL1), and LOC-scores are fractions of cells, not concentrations.
- **Periphery:** "cell periphery" and bud calls count as plasma membrane for membrane proteins and proteins annotated there, and as cytosol otherwise (abundant cytosolic proteins look peripheral because the vacuole presses the cytoplasm against the cortex). Cortical patches count as plasma membrane.
- **Not used** when the scores and the annotation share no group (534 proteins; C-terminal GFP mislocalises some secreted, lumenal and imported proteins, e.g. Hsp60, cytochrome c), for membrane proteins without a membrane call, for secreted cell-wall proteins and for ribosomal proteins (GFP-tagged r-proteins accumulate in the nucleus unassembled). Also not for proteins with a prenylated C-terminal cysteine (UniProt lipidation features: S-farnesyl or S-geranylgeranyl within the last four residues; `inventory.PRENYL_NO_CYCLOPS`). CYCLoPs and Huh *et al.* 2003 put GFP at the C-terminus, where it blocks the CaaX or Rab CC/CXC prenylation, and the tagged Rab and Rho GTPases stay in the cytosol (Ypt7, Rho2, Rho4, Rsr1, Skt5). Their annotation decides; found with the membrane proteomics test of section 9.1.
- **New groups:** a group the annotation does not list is added only from a LOC-score of 0.5, never the nucleocytoplasm (where fusions that fail to import end up), and mitochondria only for proteins of the high-confidence mitochondrial proteome.
- **Nucleus and cytosol.** Within the nucleocytoplasm group the split follows the CYCLoPs Nucleus − Cytoplasm LOC-score difference *d*: the nuclear/cytosolic concentration ratio is exp(5*d*) (12× at *d* = 0.5, 1/12 at *d* = −0.5). Splitting by volume (equal concentration) would leave proteins that imaging shows enriched in the nucleus mostly in the cytosol. The factor 5 was fitted on the dev half of an independent comparison (section 9.1) and raised agreement on the held-out half with N-terminal SWAT calls by 2.9 points (95% CI 2.1–3.7).
- **Effect:** examples of proteins whose compartment the measured shares set: proteasome RPN1 and WTM1 are nuclear, COPI coat proteins Golgi, actin-patch proteins (ABP1, SAC6) cortical, profilin cytosolic.
- **Complexes inherit the split:** the curated 26S proteasome takes the copy-weighted split of its subunits' measured weights, so most of it is nuclear. The proteasome is assembled in, and stays mostly in, the nucleus of growing cells (Laporte *et al.* 2008 J Cell Biol 181:737).

**Annotation-based rule** (proteins without usable CYCLoPs data, and the split within groups):
- **Rank order:** a protein's compartments get weights 1, ½, ¼, … in annotation order, with the first-listed location taken as primary.
- **GO-only locations (`inventory.GO_UNRANKED`):** GO terms arrive sorted alphabetically, so their order says nothing about the main location. Proteins located from GO alone get equal weights, and for membrane proteins "cell periphery" counts as plasma membrane. Otherwise the plasma-membrane syntaxin Sso1 would be mainly vacuolar ("fungal-type vacuole membrane" sorts before "plasma membrane"), as would 22 plasma-membrane transporters (Fet4, Pdr10, Hxt9, Hxt10, Dal5 and others).
- **Cytosol and nucleoplasm:** their shares are pooled and re-split by volume, i.e. equal concentration across the nuclear pore. The volumes are those of the built cell (nucleoplasm 1.65 and cytosol 18.44 µm³, against 1.56 and 18.42 as measured; the rest is pore channels and the smoothing of the nuclear surface). The nucleoplasm volume excludes the lumen of the nuclear envelope. The fitted nucleus rule above uses the same volumes.
- **Secondary mitochondrial locations:** a mitochondrial location listed after a cytosolic or nuclear primary one (e.g. SOD1, ADK1 in the intermembrane space) gets 0.1× weight.
- **High-confidence mitochondrial proteins:** for proteins in the high-confidence mitochondrial proteome whose first location is mitochondrial, any other location gets 0.1× weight. This is the reverse of the rule for cytosolic proteins with a minor mitochondrial pool. Example: PET9, the major ADP/ATP carrier, is 5% on peroxisomes rather than a third.

**Mitochondria.**
- **Sub-compartments, measured:** for 810 proteins the sub-compartment (outer membrane, inner membrane, intermembrane space, matrix) comes from SILAC-based submitochondrial fractionation (Vögtle *et al.* 2017 Nat Commun 8:290); it replaces annotated or generic locations for 252 inventory proteins. For proteins Vögtle does not cover, the submitochondrial classes of Morgenstern *et al.* 2017 (Cell Rep 19:2836; Matrix/IM, IMS/IM, OM) replace a generic "mitochondrion" (soluble proteins to the matrix or intermembrane space, membrane proteins to the inner membrane).
- **False mitochondrial assignments removed:** proteins outside Morgenstern's high-confidence mitochondrial proteome (901 proteins) that are depleted from pure mitochondria (their Class 3; 28 proteins, e.g. Glt1, Lys21, COPI coat) lose their mitochondrial share. This also holds for proteins Vögtle covers (`inventory.VOGTLE_NEEDS_MITO`): Vögtle assigned a sub-compartment to every protein it detected, contaminants included, which would put the glucan synthase Fks1, the syntaxins Sso1 and Sso2, Gas1, Erg6, Rdl1 and Cbr1 in the inner or outer mitochondrial membrane. A membrane protein that loses its mitochondrial location takes its other membranes from GO.
- **Remaining generic locations** (few copies): transmembrane proteins split 75/25 between the inner and outer membranes, soluble proteins 90/10 between matrix and intermembrane space.
- **Copy numbers:** Morgenstern's absolute copy numbers in glucose correlate with PaxDb (Spearman 0.86 for 759 mitochondrial proteins) and give the same mitochondrial share of protein mass (27% vs 25% over the 4,137 shared proteins); their total is 1.5× higher (63 M molecules), a different proteome scale. PaxDb is kept, so that the whole proteome stays on one scale.

### 4.3 Membrane proteins

- **Definition:** proteins with UniProt TRANSMEM segments. β-barrels (TOM40, SAM50, MDM10, MDM34) have no TRANSMEM annotation and are added explicitly.
- **Assigned to soluble compartments only:** these take their membrane from GO, reading "cell periphery" as plasma membrane. Copies still without a membrane are dropped (12,613 in this build).
- **ER membrane proteins:** 15% go to the nuclear envelope, in proportion to area, because the outer nuclear membrane is continuous with the ER.
- **Lipid-droplet transmembrane proteins:** placed in the ER membrane.

### 4.4 Peripheral proteins

Soluble proteins annotated to a membrane are placed in thin "peripheral" shells next to it:
- **Plasma membrane, nuclear envelope and lipid-droplet surface:** on the cytosolic side.
- **ER:** a soluble ER-annotated protein goes into the lumen only with a signal peptide or a lumen annotation (Kar2, Pdi1, Ero1 ...); the rest sit in a 25 nm shell on the cytosolic face (COPII coat and Sar1, Cdc48, Ypt1, Get3, SRP subunits, Scp160, Acc1).
- **Inner-membrane-associated mitochondrial proteins:** in the matrix.
- **Vacuole, Golgi/endosomes and peroxisomes:** a soluble protein annotated to one of these organelles goes into its lumen only if it can get there:
  - vacuole and Golgi: proteins with a signal peptide (UniProt), annotated to the lumen, or Cvt cargo (Ape1, Ams1, Ape4, which reach the vacuole by a selective-autophagy route; Lynch-Day & Klionsky 2010; Yuga *et al.* 2011);
  - peroxisomes: the matrix stays the default (matrix proteins are imported without signal peptides); only proteins UniProt places on the cytoplasmic side (Pex1, Pex6, Pex4) move out;
  - all others go into a 20 nm shell on the cytosolic face of the organelle's membrane: free V-ATPase V1 subunits, the EGO complex, Tco89 and part of TORC1, Vac8, COPI, clathrin, COPII, Arf1/2 and Rab GTPases. Without this rule they would be packed inside the organelles.
  - Complexes follow the majority of their subunits.
- **No cell-wall share without a signal peptide:** soluble proteins with a cell-wall annotation but no signal peptide (e.g. Ssa1/2, Fus3, Kss1) lose the wall share.
- **GPI-anchored proteins:** proteins with a GPI anchor (UniProt lipidation; Gas1, Ecm33, Yps1, Plb1 and others) are soluble by the transmembrane definition and annotated to the cell membrane, so the peripheral rule would put them on the cytosolic face of the plasma membrane. Their plasma-membrane and cytosol shares go to the wall region instead; the model has no separate layer between the bilayer and the wall.
- **"Spindle pole":** the UniProt term sends a protein to the nuclear envelope only for the 16 components of the spindle pole body itself, which section 6.2 then draws; for all other proteins (calmodulin, for example) the term is ignored and their other annotations decide.
- **Capacity of the shells (`wc3d.shell_capacity`; off in this build):** Magnusson's model asks a membrane-face shell to hold at most the sphere volume fraction that the cytosol is asked to hold; beyond that, every species of the shell is reduced by the same factor and the rest of its copies go to the cytosol as the protein's soluble pool. The packer preset of this build has no shell cap (section 8.2), so every shell is asked for its full share. A peripheral protein exchanges between its membrane and a soluble pool, and the annotation gives no bound fraction; much of the Arf1 and coatomer pool is probably cytosolic at any moment, which the imaging-based Golgi weight cannot separate.
- **Result:** the vacuole face holds 130,700 copies (98.6% of its request), the Golgi/endosome face 298,200 (86.9% of its request of 343,200).
## 5. Structures

### 5.1 Bead representation and mass

- **Beads:** the Cα for amino acids, and P (or C4′) for nucleotides.
- **Mass:** for densities, a residue counts as 110 Da and a nucleotide as 330 Da. Densities therefore count proteins and the RNA and DNA of the structures (rRNA, tRNA, nucleosomal DNA): they are macromolecular densities. Placed protein mass is 3.49 pg (inventory 3.50 pg); placed macromolecular mass, with that RNA and DNA, is 4.14 pg.
- **Disordered segments (`library.unified`):** AlphaFold models are used full length, minus UniProt-annotated signal, transit and propeptides. Disorder is called by a rolling rule (mean pLDDT < 50 over 11 residues; shorter runs than 10 residues stay rigid). A protein with more than 50 disordered residues keeps its confident core as residues and gets one coarse blob per disordered segment: a sphere of 1.5 times the segment's volume next to its anchor residue. Residues of the mature sequence that a PDB entry does not resolve become blobs the same way. Blobs count in the mass and in packing; the viewer fills each blob with one bead per residue, so they appear as loose bead clusters (2,843 of the 6,316 types carry blobs).
- **No structure:** proteins without an AlphaFold DB model get a placeholder of the right size (8 placed; TOM1, 749 copies in the inventory, has no model and is not placed).

### 5.2 Choice of structure (in order of preference)

1. **Curated PDB complexes** (a list of PDB entries built by the common PDB builder; copies by the copy rule below, except nucleosomes and pores, which take their geometry counts):

   | Complex | PDB |
   |---|---|
   | 80S ribosome (with Asc1 and Stm1, section 6.5) | 4V88 |
   | Nuclear pore complex | 7N9F |
   | Nucleosome | 1ID3 |
   | 26S proteasome | 6FVT |
   | Fatty acid synthase | 2UV8 |
   | CCT | 4V94 |
   | RNA polymerase I | 4C3I |
   | RNA polymerase II | 1WCM |
   | RNA polymerase III | 5FJ8 |
   | Pma1 hexamer | 7VH5 |
   | V-ATPase | 7TMR |

2. **Pre-ribosomes** (ribosome assembly intermediates; section 6.6), one yeast cryo-EM structure per stage, with all their RNA:

   | Stage | PDB | Compartment | Particles |
   |---|---|---|---|
   | 90S pre-ribosome (SSU processome) | 5WLC | nucleolus | 2,784 |
   | Nucleolar pre-60S (state E1) | 7R7A | nucleolus | 6,849 |
   | Nucleoplasmic pre-60S (Rix1–Rea1) | 6YLH | nucleoplasm | 5,499 |
   | Cytoplasmic pre-60S (Nmd3, Lsg1, Tif6) | 5T62 | cytosol | 6,238 |
   | Pre-40S | 6FAI | cytosol (85%), nucleoplasm (15%) | 2,982 |

   - **Copy number:** the copy rule of all complexes (below), the median of the stage's measured subunits. The particles consume their factors before the Complex Portal step, so subcomplexes that are mostly particle-bound (UTP-B, PeBoW, Noc2–Noc3, Nog1–Tif6) are not placed free.
   - **Ribosomal proteins** in the particles come out of the same pools as the mature 80S, which is assembled after them.
   - **Total:** 24,400 particles, 11.5% of the mature ribosomes. At a production rate of about 2,000 ribosomes per minute for an average cell (Warner 1999), scaled to this cell, this is 2–4 minutes per stage.
   - **Placed:** the nucleolus cannot hold its request, and the request is not thinned (section 8.2): 5,503 of the 6,849 nucleolar pre-60S and 2,773 of the 2,784 90S particles are placed (331 of those on nascent transcripts), the other stages 98–100%.
3. **Complex Portal complexes** (195) with a *S. cerevisiae* RCSB assembly. Rules (shared with the pipeline's human cell):
   - **Acceptance:** the best entry must cover at least 50% of the complex's subunit mass (ranked by mass covered, then resolution), and at least 60% of the covered subunits' residues must be modelled; uncovered subunits stay monomers or AlphaFold pairs; a membrane entry must resolve at least half of the TM residues.
   - **RNA chains** are kept only where they belong to the complex: snoRNAs, snRNAs, telomerase RNA, and mitoribosomal rRNA.
   - **Copy number:** the median of the directly measured subunits; with three or more measured subunit types a subunit more than 4× below the median is left out of the complex, and subunits below the median within 4× are raised to it; a pair takes its smaller partner; a complex is not built when a subunit it needs is used up.
   - **Mitochondrially encoded subunits** (COB, COX1–3, ATP6, ATP8, OLI1, VAR1) count as unmeasured when setting copy numbers (raised, never left out), because mass spectrometry badly under-detects them.
   - **Subunit bookkeeping:** subunits are consumed from the monomer pool, so total protein copies are conserved; raised copies are logged (0.075 pg, with a per-gene mass-balance gate).
   - **Order and sharing:** complexes are taken in order of mass per cell, each built from the subunits still available, so overlapping variants may all be built.
   - **TORC1 and TORC2:** Tor1 is the main kinase of TORC1 and Tor2 the kinase of TORC2, but the deposited TORC1 structure (7PQH) has Tor2. The shared rules use no paralogue template, so TORC1 is built only as its Tor2 variant (Tor2–Lst8, 199 copies) and TORC2 as 19 copies, both on 9RST, and Tor1 stays free (267 copies). Magnusson's model builds the Tor1 variant on 7PQH and TORC2 as the 2:2 dimer 9RSS.
   - **Location:** the mean of the subunits' compartment weights, each subunit weighted by 1 / (number of Complex Portal complexes it belongs to): a subunit shared between complexes (Tor2 and Lst8 in TORC1 and TORC2, the Lsm ring of U6 snRNP and the cytoplasmic Lsm1-7) reports a mixture of their locations.
4. **Homo-oligomers:**
   - **PDB:** one rule for both cells' homo-oligomers: 123 PDB assemblies (60 dimers, 34 tetramers, 10 trimers, 10 hexamers, 9 larger).
   - **Curated additions of Magnusson's model** (from a PDB audit: Cdc48 hexamer, Tsa1 decamer, Gln1 decamer, Mmf1 and Hmf1 trimers, Pst2 tetramer, Ynk1 hexamer) are not part of the shared rules: here Tsa1 and Gln1 are monomers, and Cdc48 is in the Cdc48–Shp1 complex (6OPC).
   - **AlphaFold:** 506 AlphaFold-predicted homodimers.
   - **Share in the oligomer (SEC-MS):** Magnusson's model puts every copy of an oligomer-annotated protein into the oligomer. Here the share follows SEC-MS profiles of yeast lysates: the Beltrao lab's SEC-MS of 2026 (YPD and NaCl conditions; unpublished, processed tables deposited with the pipeline inputs), Pang *et al.* 2020 (PRIDE PXD019513) and Swamy *et al.* 2022 (PRIDE PXD028358), combined after calibration of apparent mass. For a PDB homo-oligomer the oligomer takes the fraction of the protein's signal that elutes at 2, 3 or 4 times the monomer mass or more (for states of up to 3, up to 5 and more than 5 subunits; 0.5 without SEC-MS data), for an AlphaFold homodimer the fraction at 2 times or more (0.3 without data); the rest stays monomeric. A PDB oligomer whose SEC-MS apex lies below 0.4 times its mass can be made a monomer. Of 4,763 homo-oligomer decisions, 4,124 proteins stay monomers. Overall, 53.7% of the placed protein mass is in a modelled assembly, against 67% that SEC-MS measures as bound (over the 99% of the mass it covers).
5. **Heterodimers:** 454 AlphaFold-predicted heterodimers, from 1,252 models. Requirements:
   - ipTM ≥ 0.5.
   - The two partners share a compartment. A membrane protein may pair with a soluble partner on its cytosolic or matrix side.
   - Not both partners are subunits of an already-modelled complex.
   - Neither partner forms a larger homo-oligomer.
   - Evidence that the pair forms: SEC-MS co-elution (profile correlation r ≥ 0.6) or a STRING v12 combined score ≥ 700 (69 candidates rejected for lack of it).
   - A pair with a histone is a native histone pair (H2A–H2B, H3–H4, H2A.Z–H2B, Cse4–H4): histone folds pair promiscuously in AlphaFold (H4–H2B, H2A.Z–TAF9 and others).
   - Magnusson's model also rejects pairs of two Hsp70s and paralogue pairs without interaction evidence; these rules are not among the shared rules, so Ssa1–Ssa2 is accepted (292,500 heterodimers; doubtful, since Hsp70s act as monomers), and pairs of near-identical paralogues can be confident AlphaFold heterodimers that are homodimers in the cell.

   **Copy allocation:**
   - Each protein offers its free copies to its accepted partners in proportion to the partners' copies, and a pair forms the smaller of the two offers.
   - Pairs supported by Complex Portal or a direct IntAct interaction bind all available copies; the others bind 50%. This is an assumption: without affinity data, stable and transient interactions cannot be told apart.
6. **AlphaFold monomers** for everything else, full length, with disordered segments as blobs (section 5.1).

**Result by placed protein mass** (Table S8; the rRNA, tRNA and nucleosomal DNA of the structures not counted): experimental (PDB) structures 32.3%, AlphaFold homo-oligomers and complexes 21.5%, AlphaFold monomers 46.1%, placeholders 0.1%. By placed copies: PDB 6.6%, AlphaFold monomers 75.8%. In addition, 2.30 million tRNA models (predicted with Boltz-2) are placed.

**A systematic audit of the PDB** screened all 7,067 *S. cerevisiae* entries against the library of Magnusson's model. Of 869 distinct multi-protein subunit sets, 496 have at least 80% of their genes inside one PDB type of that model. The open candidates (a translating ribosome with tRNAs, eEF3, Ssb and eIF5A on the ribosome, 43S/48S complexes, remodelers on nucleosomes, eEF1A–eEF1Bα and others) are listed in the audit's notes, which are not part of the public repositories.

### 5.3 Membrane orientation

- **Method:** UniProt TRANSMEM residues are mapped onto the structure, through RCSB's UniProt alignment for PDB chains. A search finds the membrane normal and offset that put the most TM residues, and the fewest other residues, inside a ±1.6 nm slab.
- **Side:** from UniProt topology domains: the N side (cytoplasm; matrix for the inner mitochondrial membrane; nucleoplasm for the nuclear envelope) faces +z, the P side (lumen, intermembrane space, vacuole interior, outside) −z, for PDB and AlphaFold models alike. Without topology domains, the side carrying more soluble mass is taken as cytoplasmic.
- **β-barrels:** oriented by their β-strands, found from Cα geometry.
- **Check:** the method reproduces hand-oriented Pma1 and V-ATPase (z-coordinate correlation 1.000 and 0.9996).
- **Result:** in the packed cell, membrane proteins lie along the local surface normal (median tilt 0.0°, 99.97% of 1.18 million sampled within 1°; section 9). The distance of TM residues from the membrane mid-surface was not measured on the full-length models.

## 6. Supramolecular organisation built explicitly

These structures are built before random packing. They then act as fixed obstacles for everything packed afterwards.

### 6.1 Nuclear pores and FG mesh

- **Pores:** 93 copies of 7N9F (the in-situ yeast pore), with the pore axis along the local nuclear-envelope normal.
- **None in the nucleus–vacuole junction:** pores are absent from the envelope where it is closely apposed to the vacuole (Severs *et al.* 1976 and Pan *et al.* 2000, as cited by Kohler & Büttner 2021 and Otto & Thumm 2020). No pore centre is placed where the vacuole is closer than 92 nm (half the perinuclear space, the 45 nm junction contact distance of section 6.10 and a 30 nm margin; a pore's membrane torus has a 45 nm radius).
- **Nucleoporin bookkeeping:** each pore takes the measured copies of every nucleoporin: 8 to 48 per pore, about 550 proteins and 52 MDa in all (Kim *et al.* 2018 Nature 555:475, Supplementary Table 2A).
  - **Free pool:** PaxDb holds more scaffold and FG nucleoporins than the pores need (median 1.40 times at 3.5 pg). These exist almost only in pores; Magnusson's model caps their free pool at 25% of the copies in pores. The shared rules have no such cap: the surplus is packed free, mostly next to the nuclear envelope (e.g. 6,177 free Nsp1).
- **FG mesh:** the disordered FG-repeat domains of the FG-Nups modelled in 7N9F are threaded as self-avoiding residue chains (0.38 nm per residue, low persistence) from the first modelled residue of each chain:

  | Nup | Residues | Copies per pore |
  |---|---|---|
  | NSP1 | 1–636 | 48 |
  | NUP57 | 1–286 | 32 |
  | NUP49 | 1–269 | 32 |
  | NUP159 | 388–1102 | 16 |

  - **Confinement:** the chains stay within 60 nm of their anchor, in the pore channel, cytoplasm or nucleoplasm.
  - **Result:** 4.9 of 5.5 million residues placed (89%).
  - **Missing:** FG-Nups absent from 7N9F (NUP100, NUP116, NUP145N, NUP42, NUP1, NUP60, NUP2), so the nuclear basket side is sparse.
  - **Caveat:** the chain conformations are excluded-volume random walks, not a physical model of FG cohesion.
- **Transport receptors in the channel (`pipeline/pore_receptors.py`):** 20 receptors per pore (the Jurkat cell model's number; unchecked for yeast), drawn from the free pools of Kap95, Srp1, Kap123, Pse1, the Crm1 export complex, Mex67–Mtr2 and Ntf2 in proportion to their copies, are placed in the channel (within 22 nm of the pore axis and 25 nm of the envelope midplane) before the FG domains are threaded around them. The packer alone would never put a receptor inside a pore. All 1,860 fit.

### 6.2 Microtubules and the spindle pole body

- **Number:** 23 microtubules, made of 11,596 αβ-tubulin dimers (70% of the tubulin pool, the cap below, so all lengths are scaled by 0.80):
  - 16 kinetochore microtubules, 212 nm mean length;
  - 4 other nuclear microtubules (about 400 nm asked for before scaling);
  - 3 cytoplasmic microtubules, mean 935 nm.
- **Nucleation sites:** up to 400 minus-end sites on the 90 nm plaque are tried per microtubule, since the rings nearly fill the plaque. With the nucleolus on the vacuole side (section 3.3) the spindle pole body faces open cytoplasm, so cytoplasmic microtubules can be built.
- **Lattice:** an ideal 13-protofilament, 3-start lattice with a seam. The lateral geometry comes from 8QV3 (native yeast γ-TuRC-capped microtubule, cryo-ET). The dimer is 5W3F, with an 8.3 nm axial repeat.
- **Caps:** each minus end has a γ-tubulin ring of 7 γ-TuSCs from 8QV3. The 20 nuclear rings book 14 Spc110 each (280 Spc110–calmodulin heterodimers) from the pools.
- **Growth:** from 90 nm plaques at the spindle pole body. Microtubules bend away from membranes, with a minimum radius of curvature of 300 nm.
- **Assumptions:** the lengths (G1-like), and the 70% cap on the use of the tubulin pool.
- **Spindle pole body plaques (`pipeline/spb.py`):** the SPB is a layered cylinder in the envelope (cryo-EM of isolated SPBs, Bullitt *et al.* 1997 Cell 89:1077; integrative model of the core, Viswanath *et al.* 2017 Mol Biol Cell 28:3298). Each SPB protein goes into its layer, a disc of the plaque radius (90 nm) on the SPB axis: outer plaque (Spc72, Nud1; 45–75 nm above the outer membrane), Cnm67 (20–50 nm), central plaque (Spc42, Spc29, calmodulin; 3–25 nm), inner plaque (Spc110; 3–60 nm below the inner membrane), half-bridge (Sfi1, Kar1; beside the plaques).
  - **Core stoichiometry rule:** Spc42 : Spc29 : Spc110 : Cmd1 : Cnm67 = 2 : 1 : 1 : 1 : 1 (Muller *et al.* 2005 Mol Biol Cell 16:3341, as used by Viswanath *et al.* 2017), scaled to the Spc110 at the SPB, with one calmodulin per Spc110.
  - **Result:** all Spc110 of the inventory is in Spc110–calmodulin heterodimers (1,232), which are booked to the rings or packed with the rest of the proteome, so no free Spc110 is left for the SPB. Hence no Spc110 and no calmodulin are placed at the SPB, and the 2 : 1 : 1 core scaling does not run: Spc42, Spc29, Cnm67, Nud1, Spc72, Sfi1 and Kar1 are each filled from their pools until the plaque layers are full. 1,809 units are placed: Spc42 379, Spc29 357, Cnm67 390, Nud1 373, Spc72 162, Sfi1 110, Kar1 38. The absolute number per SPB is not measured here. Layer heights are approximate (unchecked). Simplification: the envelope has no fenestra, so the central plaque sits on its cytoplasmic face. What does not fit stays free.

### 6.3 Chromatin

- **Rabl configuration:** each chromosome is two arms, both starting at its centromere, within 20 nm of its kinetochore-microtubule tip at the spindle pole body, and running to a telomere at the nuclear envelope. Arm lengths come from the S288C centromere positions (32 arms; chromosome XII-R is split where the rDNA array sits, so it runs into the nucleolus and out again, and the rDNA itself is in section 6.6).
- **Fibre path:** each arm is a worm-like backbone with the mass density and persistence length measured for interphase chromatin in living yeast (Bystricky *et al.* 2004 PNAS 101:16495: 110–150 bp/nm and 170–220 nm; the middle values 130 bp/nm and 195 nm are used): the backbone advances 1.27 nm per 165 bp nucleosome repeat. Nucleosomes sit within 60 nm of the backbone, each within reach of the previous one: dispersed, irregular clutches, not a regular 30 nm fibre, as in-situ cryo-ET of yeast nuclei suggests. The backbone drifts towards the arm's target as its remaining contour runs short, so arms wander freely at first and end at their telomeres.
  - **Why:** a walk with one nucleosome per 12.5 nm step (about 13 bp/nm) makes short stretches far too extended (rms 214 nm at 20 kb against 118–160 nm in vivo) while long stretches are compressed by the nucleus.
  - **Fibre radius:** 60 nm, chosen among nine pre-pass variants (compaction 60–130 bp/nm, persistence 70–195 nm, radius 20–120 nm) as the only one whose R(s) lies inside the chain inferred by Arbona *et al.* 2017 (Genome Biol 18:81; 53–65 bp/nm, persistence 52–85 nm, from imaging and Hi-C together) at both 20 and 100 kb. A 20 nm radius gave far too many contacts within chromosomes. The Hi-C test is therefore partly tuned: it was looked at in this choice.
  - **Telomere steering:** a failed placement turns the backbone with a pull towards the target that grows as the contour runs short (drift weight capped at 5), and each telomere target is moved towards the pole until it lies within 80% of its arm's contour of the start (`TEL_REACH`).
- **Measured nucleosome positions (`pipeline/nucleosome_map.py`):** the path is built from a measured nucleosome map: one nucleosome per measured dyad, in genomic order, so every nucleosome carries its genome position (`nuc_bp` in the pre-pass).
  - **Map:** dyads called from the H3 chemical-cleavage dyad maps (H3Q85C; W303 background, YPD) of Chereji *et al.* 2018 (Genome Biol 19:19; three replicates summed; sacCer3, the coordinates of the model's chromosomes). The signal is smoothed (Gaussian, 15 bp), and peaks are taken from the highest down, each excluding 135 bp on both sides, while the signal is above half its genome-wide median; below that the DNA counts as nucleosome-free. That gives 66,245 dyads. Dyads inside promoter nucleosome-depleted regions are then removed: the regions between the upstream stable nucleosome and the +1 nucleosome in Rossi *et al.* 2021 (Nature 592:309, Supplementary Data 1; 10,313 regions; dyads more than 73 bp inside both boundaries). That removes 1,758, leaving 64,487 nucleosomes on the arms (spacing median 169 bp, 4.3% of gaps over 300 bp). The chemical map of Brogaard *et al.* 2012 (Nature 486:496) is on the older sacCer2 coordinates, and Jiang & Pugh 2009 on an intermediate pre-sacCer3 release, so neither is used.
  - **Checks:** a nucleosome-free region 200–100 bp upstream of start codons (0.4 times the flanking density) and a phased array downstream. Confirmed origins sit in wider gaps (median 236 bp between the flanking dyads, against 174 bp at random positions), as expected from origin nucleosome positioning (Eaton *et al.* 2010 Genes Dev 24:748).
  - **Count:** the inventory takes the map's count (64,487 plus the rDNA). 63,526 remain after Pol II and origins evict theirs, still 6–11% more than the 57,000–60,000 per cell measured by absolute occupancy (Oberbeckmann *et al.* 2019 Genome Res 29:1996; held out, not tuned to): a population map holds positions that a single cell does not all occupy.
  - **Held-out tests (`validation/nucleosome_test.py`):** the absolute occupancy at 13,807 restriction sites (Oberbeckmann 2019) is 0.75 at sites inside a placed model nucleosome and 0.56 outside (AUROC 0.76; 80% of sites covered against a mean occupancy of 0.72). Of the MNase nucleosomes of Weiner *et al.* 2015 (unstressed), 80% have a model dyad within 40 bp. ATAC-accessible regions (Schep *et al.* 2015) hold 10% fewer model dyads per kb than the genome average; the merged regions are 1.3 kb wide, so the test is coarse.
  - **DNase I at base resolution (`validation/dnase_test.py`; held out):** 83 million DNase I cuts in log-phase cells (Zhong *et al.* 2016 Genome Res 26:351; W303 in YPD, two replicates, lifted from sacCer2 to sacCer3). Around the model's dyads the cut density dips to 0.62 of the genome mean at the dyad and rises to 1.04 in the linkers 75–95 bp away; the core (±50 bp) is cut 0.66 times as often as the linkers, and 76% of nucleosomes are cut less in their core than in their own linkers. In 50 bp bins, stretches without a model nucleosome are cut 2.4 times the mean and fully covered ones 0.71 times. DNase-hypersensitive sites of BY4741 (Zelin *et al.* 2012 Mol Cell 48:459; 3,260 peaks) have a model occupancy of 0.63 against 0.76 genome-wide.
- **DNA-constrained nucleosome chains (shared with the pipeline's human cell, `wholecell/chromatin/dnachain.py`):** the fibre path above, its backbone smoothed over 15 nucleosomes, guides the chain. Along it each nucleosome (1ID3, with its wrapped DNA) is grown from the previous one through its measured linker, B-DNA with thermal bend and twist stored as clash-checked beads every 3 bp, so consecutive nucleosomes are joined by a continuous DNA path. Of the 64,454 links, 80% close with the canonical entry–exit geometry, 10% after extra unwrapping and 9% after an escalated search; 32 are left free. The chains are then relaxed by Monte Carlo moves on a GPU with a weak face-to-face attraction between nucleosomes (nucleosomes move by up to 38 nm).
- **Linker histone and nucleosome state:** one rule shared with the human cell gives every nucleosome a weight by its chromatin state and scales the weights to the Hho1 copies of the inventory (6,336, about one per ten nucleosomes). 6,341 arm nucleosomes (9.8%) are flagged H1-bound (57% of them at promoters) and keep the closed entry–exit geometry of the crystal structure; 6,266 Hho1 are placed on them, 4–7 nm out along the dyad. All other arm nucleosomes are open, with 10 bp of DNA unwrapped at each end. In the viewer, DNA (wrapped and linker) is cream, histone octamers orange and Hho1 dark orange.
- **Telomeres:** gathered in 7 foci at the nuclear envelope (6–8 seen by immunofluorescence; Gotta *et al.* 1996), 25 nm inside the inner nuclear membrane. A focus's angle from the spindle-pole axis grows with the arm length of its telomeres, 35° for the shortest to 115° for arms of 700 kb or more. That angle range is an assumption; the trend is from Hi-C and imaging (Duan *et al.* 2010; Therizols *et al.* 2010). The foci stay out of the nucleolus.
- **Result (in the nucleus of 2.0 µm³, with the nucleolus facing the vacuole and the spindle pole body on the other side; section 3.3):** all 64,487 nucleosomes placed, 63,526 left after Pol II and origins evict theirs. Telomere-to-pole distance follows arm length (Spearman 0.85). Against the contact maps of G1 (Lazar-Stefanita *et al.* 2017) and log-phase cells (Swygert *et al.* 2019) (`validation/hic_test.py`), as provided and ICE-balanced: 53% / 59% of contacts within chromosomes (Hi-C 37–41% / 39–51%), P(s) slope −1.14 / −1.15 (−1.08 to −1.27 / −1.07 to −1.35), centromere clustering 11.9× / 11.0× (4.0–5.3× / 4.0–7.2×), telomere clustering 1.7× balanced (1.7–3.6×). Balanced, the contact decay and the telomere clustering are inside the range of the two maps; the share of contacts within chromosomes and the centromere clustering are above both: the Rabl layout is too strong. Rms distances along the chromosome: 179, 276, 374 and 512 nm at 20, 50, 100 and 200 kb. At 20 and 50 kb that is inside the chain inferred by Arbona *et al.* 2017 (163–223 and 273–382 nm), at 100 and 200 kb below it (393–553 and 561–792 nm). Which chromosome pairs touch is not reproduced (balanced correlation 0.13 and 0.28 with the two maps), but the two maps also disagree with each other on that.
- **Linker DNA:** joins consecutive nucleosomes as clash-checked DNA beads (above; 1.39 million beads), which the packer treats as obstacles.
- **Genome positions:** every nucleosome, linker, Pol II and nascent transcript carries its genome position in the build (`pipeline/polymer_annot.py`); Magnusson's viewer shows them on hover. This viewer names chromatin and polymer threads by kind only.
- **Transcribing Pol II:** per-gene numbers of engaged Pol II from genomic run-on (Pelechano *et al.* 2010 PLoS One 5:e15442, Table S1; 691 per cell over 4,670 genes, about 2% of all Pol II), at uniform positions along each gene (SGD coordinates).
  - **On the arms:** a polymerase replaces the nucleosome nearest its position in bp. The nucleosome at a polymerase's position and its two neighbours are removed (nucleosomes are evicted around elongating Pol II), and the polymerase takes the middle one's place. Its DNA axis comes from the elongation complex 1Y1W, superposed on the library 1WCM to 0.01 nm, and lies along the chain. DNA runs from the upstream nucleosome through the cleft to the downstream one.
  - **Nascent RNA:** threaded from the RNA exit, as long as the polymerase has transcribed, 2 nt per bead.
  - **Source pool:** engaged polymerases come out of the free Pol II pool.
  - **Result:** 305 of the 654 polymerases asked for are placed on their genes, evicting 915 nucleosomes; 175 of 317 kb of nascent RNA is placed.
- **Licensed replication origins (`pipeline/origins.py`):** the model cell is G1-like, so each confirmed origin of OriDB (Siow *et al.* 2012 Nucleic Acids Res 40:D682; 410 'Confirmed', sacCer3) gets one MCM2–7 double hexamer (7W8G) and one ORC (7TJH).
  - **Placement:** the double hexamer goes in the gap between the two measured nucleosomes that flank the origin, its long axis (the DNA channel) along the line joining them. ORC sits beside it.
  - **Where it does not fit:** the chromatin packs nucleosomes too densely for a 21 nm double hexamer between most flanking pairs. It is then moved up to 25 nm out of the chain (the origin's free DNA looping out). Where that fails too, the two flanking nucleosomes are evicted (last resort: two on each side).
  - **Result:** 370 of 410 origins licensed, with 359 ORC and 46 nucleosomes evicted.
  - **Limits:** one double hexamer per origin is a lower bound, since efficient origins load several (unchecked). The rest of the MCM and ORC pools stay free in the nucleoplasm.
- **Kinetochores (`pipeline/kinetochores.py`):** one per chromosome on its kinetochore-microtubule plus end: a CCAN bound to centromeric DNA with Cbf1 (8OVW) just beyond the plus end along the microtubule axis, and 6 MIND (Mis12) complexes (9S5N) in a ring around the plus end. Quantitative imaging counts per kinetochore in metaphase two Cse4, one or two copies of the inner proteins, 6–7 MIND, 8 Ndc80 complexes and 16–20 DAM/DASH (Joglekar *et al.* 2006 Nat Cell Biol 8:581, Table 1), so the model's 6 MIND, 8 Ndc80 and 16 DASH are within the measured counts. The chromosome's two arms start beyond the CCAN. All 16 CCAN and 96 MIND fit.
  - **Outer kinetochore:** per kinetochore 16 copies of each DASH/Dam1 subunit (Joglekar's count) in a ring 16–32 nm from the microtubule axis over its last 5–60 nm, and 8 copies of each Ndc80-complex subunit (Ndc80, Nuf2, Spc24, Spc25) in a band from the lattice to just beyond the tip; 2,952 of 3,072 subunits fit. Both complexes are placed as their AlphaFold subunits (no assembled library types), so the ring is approximate. Not built: the Cse4 nucleosome.
- **Chromatin proteins at their sites (`pipeline/chromatin_sites.py`):** ChExMix peaks of the ChIP-exo survey of Rossi *et al.* 2021 (about 400 chromatin proteins, YPD, sacCer3; filtered peak files of the paper's repository, 188,489 peaks).
  - **Which proteins:** each protein that is a library type of its own in the nucleoplasm (subunits of complexes the inventory does not assemble, such as TFIIH, Mediator or SAGA, are placed one by one, so they gather at the same promoters).
  - **How many:** min(peaks, 30% of its nuclear copies) copies go on sites, drawn without replacement with probability proportional to the peak's tag count. The 30% bound share is an assumption (unchecked); the rest stay free.
  - **Geometry:** the DNA point of a site is interpolated between the two measured nucleosomes that flank it. The protein (random orientation) comes within 5 nm of it with one of its spheres, on the side away from the local nucleosome mass, and overlaps nothing else.
  - **Result:** 18,436 of 49,287 wanted copies of 270 proteins fit (37%); the chromatin leaves little room next to most linkers. The peak calling excluded the rDNA, tRNA genes and telomeres, so Pol III at tRNAs and Sir/Rap1 at telomeres are under-represented.
- **tRNA genes, telomeres and silent chromatin (`pipeline/trna_telomeres.py`):** the ChIP-exo peak files exclude tRNA genes and telomeres, so these sites are placed with the same geometry (`chromatin_sites.place`, one copy per site): one Pol III and one copy of each TFIIIC subunit in the library (Tfc1, Tfc7) on each of the 275 nuclear tRNA genes (SGD); 17 Rap1 at each of the 32 chromosome ends (TG1–3 tracts of about 300 bp with a Rap1 site every 18 bp on average: Marcand *et al.* 1997 Science 275:986); per Sir-bound nucleosome, two Sir3 and one each of Sir2 and Sir4 (saturating stoichiometries on reconstituted arrays, Swygert *et al.* 2014 Nat Commun 5:4751 and 2018 PNAS 115:12447, so upper bounds in cells). The chromatin is crowded, so only part fits (617 of 2,088 copies placed: Pol III on 95 of 275 tRNA genes, Tfc1 181, Tfc7 155, Rap1 61, Sir2 2, Sir3 98, Sir4 25).
  - **Which nucleosomes are Sir-bound (`pipeline/silent_chromatin.py`):** those where Sir3 ChIP-seq is enriched at least 5-fold over input in both replicates (anti-Sir3 ChIP of cycling W303 cells in YPD; Brothers & Rine 2022 eLife 11:e75653), within 30 kb of a chromosome end or in HML or HMR: 238 placed nucleosomes at 28 of the 32 ends (111 within 3 kb, 70 at 3–10 kb, 57 at 10–30 kb).
    - **Threshold and region, set before the test:** the same laboratory's untagged and *sir3Δ* controls reach about 1 and 4–5 at silent loci, and highly expressed genes are "hyper-ChIPable" (Teytelman *et al.* 2013 PNAS 110:18602): nucleosomes at TDH3 and other such genes pass the threshold and are excluded by the 30 kb limit.
    - **Caveat:** the strains express Sir3 fused to a methyltransferase, not untagged Sir3.
    - **Held-out test (`validation/silent_chromatin_test.py`):** 78% of the Sir-bound nucleosomes are H4K16-hypoacetylated (below the genome's 10th percentile; Weiner *et al.* 2015; Sir2 deacetylates H4K16), against 8% of all nucleosomes. Sir4 ChIP-seq (Goodnight & Rine 2020 eLife 9:e58910; with an untagged control at 0.85) is enriched 36-fold on them. A simpler rule (every nucleosome within 3 kb of an end and in HML/HMR, 529) gives 29% and 4-fold.
  - **Check (conflicting evidence):** by FISH, tRNA genes cluster at the nucleolus (Thompson *et al.* 2003 Science 302:1399; Haeusler *et al.* 2008 Genes Dev 22:2204), an arrangement the model has no rule for; the balanced contact maps show no excess of trans contacts between tRNA-gene bins (1.05× and 1.00×; the model 1.11×), so no rule was added. The distance of tRNA genes from the nucleolus was not measured on this build.
- **A relaxed polymer instead of the fibre path (tested in Magnusson's model, not adopted; `pipeline/chromatin_polymer.py`):** a coarse Langevin polymer of each arm (2 kb beads; Arbona's 60 bp/nm and 70 nm persistence; centromeres tethered, telomeres near the envelope) improved the contact decay but made the chromosomes more territorial and the centromeres more clustered in all variants tried, so the fibre path stays (the relaxation above is local and follows it).
- **Not modelled:** inter-chromosomal contacts beyond the Rabl layout, histone variants and marks as structure (H2A.Z, H3K4me3, H3K36me3, H3K79me3, H3K56ac, H3K9ac and H4K16ac of the nearest unstressed MNase nucleosome within 40 bp in Weiner *et al.* 2015 are attached to 83% of nucleosomes in `work/chromatin/nucleosome_genome.parquet`, as annotation only; readers are not placed by them), cohesin and condensin.

### 6.4 Actin

The ACT1 pool (140,600 copies) is split by assumption: 30% in cables, 30% in patches, and the rest monomeric or in profilin, cofilin and Srv2 heterodimers.

**Cables:**
- **Number:** 10 cables, 79 filaments, 42,179 subunits and 116 µm of filament in total.
- **Position:** 90 nm beneath the plasma membrane, along great circles.
- **Bundle:** filaments sit on a hexagonal lattice 12 nm apart (assumed fimbrin bundle spacing).
- **Filament structure:** yeast F-actin 9GO5, 167° and 2.76 nm per subunit.
- **Tropomyosin:** 8,037 TPM1 coiled-coil dimers (96% of 8,345 sites), one per 5 actins per strand. The path is transferred from the mammalian actin–tropomyosin structure 5JLF, because no yeast structure exists. The chains are wound as an ideal coiled coil.

**Endocytic patches:**
- **Number:** 28 patches of about 1,500 actin each (41,996 subunits), one at each endocytic invagination (section 3.2; the number of sites follows the plasma-membrane area). The network grows in the cytosol around the tube.
- **Amphiphysin on the tubes:** Rvs161–Rvs167 heterodimers on the tubular part of every invagination deeper than 50 nm, between the neck and the coated tip region (the last 35 nm). Their number rises linearly to 100 at 100 nm depth: Rvs assembles from about 50 nm and peaks at about 100 Rvs167 at scission (Picco *et al.* 2015 eLife 4:e04535). Each dimer lies around the tube with its concave face on the membrane. The dimers sit on a lattice: rings of as many dimers as the circumference holds at the dimer's residue length (10.6 nm), stacked every residue width (5.8 nm) and each turned by half a dimer, filled in random order; neighbouring dimers and the membrane are kept clear residue by residue, everything else is tested with the sphere trees. 273 of the 586 called for fit on the 24 nm tubes. The lattice has only 500 slots: tubes 24 nm wide and at most 100 nm deep, with the last 35 nm coated, cannot hold the measured number, and the heterodimer (the Complex Portal entry of the shared assembly rules; 747 residues, 129 of them in disorder blobs) is compact rather than a 20 nm crescent.
- **Endocytic coat:** Sla2, Sla1 and End3 on the tip of each invagination (the last 35 nm; at flat sites, the membrane patch under the actin), with numbers per site from Picco *et al.* 2015. Sla2 is about 40 throughout. Sla1 (about 90) and End3 (about 60) are present at the start and disassemble during invagination, here linearly to none at 100 nm depth (assumption). Placed: Sla2 1,120, Sla1 1,189 of 1,302, End3 740 of 867. Orientations are random, since there is no structure of the coat. Each molecule sits as close to the membrane as it fits.
- **Not built:** clathrin, Pan1, the epsins Ent1/2. Picco *et al.* also count about 3,000 actin per site at peak, twice the 1,500 used here.
- **Branching:** dendritic networks branch at 73° from Arp2/3 complexes (2,827 branches, assembled from the Arp2/3 subunit pools). The branch-junction geometry is 8UXW. The yeast Arp2/3 subunits are AlphaFold models superposed on the fission-yeast template, 32–74% identity.
- **Capping:** capping protein (from 8F8Q; 1,527 placed) caps filaments after 20 ± 6 subunits. Filaments that end against an obstacle stay uncapped.
- **Orientation:** barbed ends face the membrane.
- **Collision checks:** residue by residue inside each patch. Small overlaps remain inside the built structures (tropomyosin on its filament, filaments within a bundle, Arp2/3 at its branch); the residue-level overlap count was not measured on this build.

Not built: fimbrin cross-links, septins, formins.

### 6.5 Ribosomes and mRNA

- **Gene-specific mRNAs (`pipeline/mrna_genes.py`):** every mRNA is a transcript of a named gene, drawn from per-gene molecules per cell (Pelechano *et al.* 2010, Table S1), scaled to 44,946 mRNAs of 4,419 genes in one draw (section 2.2). Its length is 5′ UTR + CDS + 3′ UTR + poly(A). The CDS is the sum of the SGD CDS segments of the ORF (introns left out; a 5′ UTR intron is subtracted where the measured UTR is longer than it). UTRs and poly(A) are per gene where measured: TIF-seq UTRs in YPD for 4,298 genes (Pelechano *et al.* 2013 Nature 497:127) and PAL-seq total-RNA tails for 3,454 genes (Subtelny *et al.* 2014 Nature 508:66); other genes take 50, 120 and 33 nt (near the data medians). Ribosome load is weighted by per-gene translational efficiency from the same ribosome profiling (Subtelny *et al.* 2014; clipped to 0.1–10 times the median). Tables and their derivation: `pipeline/data/mrna/README.md`.
- **Polysomes:** each mRNA is untranslated with one probability for all genes (0.163), chosen so that 77.3% of molecules are on ribosomes (Arava *et al.* 2003, Table S3, averaged over molecules; the gene average is 71.7%); the others carry Poisson(CDS × TE / s) ribosomes (TE: translational efficiency, above), with s set so that the density averaged over translated molecules is the measured 0.468 per 100 nt of ORF (s = 269 nt at TE 1). The number of mRNAs is then set by the measured polysome share (`polysome.POLY_FRACTION` = 0.835), and the direct counts of mRNAs per cell become a test. Per-gene occupancies and densities of Arava *et al.* and ribosomes per mRNA of Riba *et al.* 2019 are tests (`validation/mrna_occupancy.py`) that were not run on this build.
  - **Result:** 44,946 mRNAs; 161,752 ribosomes on 34,697 mRNAs, 79.2% of the 204,198 cytosolic ribosomes (measured 82–85%; chains end where they run out of space); free mRNAs 22.8% (10,249; measured 22.7%).
  - **Chain geometry:** the mRNA between two ribosomes is a flexible single strand of (spacing − 28 nt footprint) nucleotides; the distance from one ribosome's exit to the next one's entry is drawn from the end-to-end distribution of a Gaussian chain of that contour (persistence 1.5 nm, 0.6 nm per nt; rms about 14 nm), within a 70° cone around the exit direction.
  - **Spacing:** the free nucleotides between neighbouring ribosomes are drawn from an exponential distribution around the mRNA's mean (ribosomes load independently), and the walk keeps a drawn linker while it tries up to 40 orientations of the next ribosome, with up to 1,200 failed tries per chain.
  - **Not modelled:** the stacked relative orientations of ribosomes in tightly packed polysomes (cryo-ET).
  - **mRNA channel:** the path through each ribosome comes from 7ZW0, superposed on 4V88.
  - **Collided ribosomes (`polysome.disome_pose`):** where the drawn free mRNA between two neighbours is at most 5 nt, the trailing ribosome takes its pose in the yeast collided disome 6I7O (Ikeuchi *et al.* 2019 EMBO J 38:e100276; both ribosomes superposed on the library 80S by sequence-aligned rRNA phosphates, median deviation 0.10 nm). The cut-off is from disome footprints (57–63 nt against 27–29 nt for monosomes; Meydan & Guydosh 2020 Mol Cell 79:588). The coarse sphere trees overlap in the structure's pose, so the trailing ribosome is moved 4.5 nm apart along the line between the centres (25.8 nm between centres, exit-to-entry 8.0 nm), keeping the structure's relative orientation; the poly(A)-stalled disome 6T83 (Tesina *et al.* 2020) lies within 15° and 2.9 nm of 6I7O. How often it happens follows from independent loading alone. If the pose clashes, the ribosome is placed with a 5-nt linker.
  - **Result:** mean 4.7 ribosomes per translated mRNA. Chains stop where they run out of space, so 95% of the 170,111 ribosomes meant for polysomes are in them; the rest are free. 3,176 ribosomes were placed collided behind their neighbour: 3.1% of cytosolic ribosomes are in collided pairs, against 5.8% by disome profiling (Zhao *et al.* 2021 Genome Biol 22:16; test). Exit-to-entry distances: median 14.9 nm (5–95% 7.3–38.2 nm); 13.9% of cytosolic ribosomes are in tight pairs (under 8 nm), against 14.5–18.6% by cryo-ET (`validation/ribosome_cryoet.py`).
  - **Spacing of all ribosomes:** 18.4 µM of cytosolic 80S (11,098 per µm³). The median nearest-neighbour distance is 28.2 nm over all of them and 31.3 nm when thinned at random to the density of the cryo-ET picks (5,200 per µm³), against 29.4 nm in the tomograms.
- **Full-length mRNA:** all mRNAs are threaded at full length through the cytosol before protein packing.
  - **Lengths:** gene-specific (above). The 5′ tail is the 5′ UTR plus the part of the CDS upstream of the ribosomes (assumed centred on the CDS); the 3′ tail the rest. Each thread records its gene (`mrna_gene` in the pre-pass).
  - **Representation:** one bead per nucleotide, 0.6 nm apart.
  - **Polysome tails:** the untranslated remainder leaves the first and last ribosome as 3′ and 5′ tails. The 5′ side gets 10–40% of it.
  - **Result:** 86.2% of the target nucleotides were placed. Threads that run out of room end early. In all, 47.2 million nucleotides of mRNA are drawn, including the ribosome channels.
  - **Proteins on the ends (`pipeline/mrnp.py`):** Pab1 on each 3′ end, max(1, poly(A) // 27 nt) copies up to 3 (a footprint of about 27 nt, unchecked; per-gene tails, so mostly one), and one eIF4E (Cdc33) on each 5′ cap. Each is an AlphaFold monomer at a random orientation with one of its spheres touching the end bead. Copies come out of the free pools. 38,768 Pab1 fit on the 44,879 3′ ends (86% of the 44,932 wanted) and 31,799 eIF4E on the 44,916 5′ ends (71%; the free eIF4E pool, 31,818 copies, is smaller than the number of mRNAs). eIF4G, eIF4A and the closed loop are not modelled.
- **ER-bound ribosomes:** Magnusson's model docks ribosomes on translocons in the ER and the outer nuclear membrane (Ssh1 on 2WW9, yeast 80S–Ssh1; Sec61 on 7KAH; 80% of free translocons ribosome-bound, an assumption).
  - **This build:** the shared rules have no ribosome–translocon entry; the Ssh1 and Sec61 translocon complexes (5,911 on 2WW9 and 7,416 on 7AFT, their protein chains only) sit in the ER and outer nuclear membrane without ribosomes.
  - **ER-associated ribosomes:** tomograms show 550–900 ribosomes per µm² on the cytoplasmic face of the cortical ER (West *et al.* 2011 J Cell Biol 193:333). The translocon pools fall far short of that, so more free ribosomes are packed in the band next to the ER and the outer nuclear membrane (the outer nuclear membrane is assumed to match). 5,131 ribosomes are placed in the band next to the ER and none next to the outer nuclear membrane. The ribosome density next to the cortical ER (`validation/er_ribosome_density.py`) was not measured on this build.
  - **Not modelled:** ER-bound single ribosomes joined into the chains of secretory mRNAs.
- **mRNAs at the mitochondrial surface (`pipeline/mrna_localization.py`):** polysomes of genes whose translating ribosomes are enriched next to the mitochondrial outer membrane are tethered to it. The genes are the 223 −CHX calls of proximity-specific ribosome profiling in glucose (Williams *et al.* 2014 Science 346:748); 542 polysomes of 167 genes are tethered.
  - **Tether:** the first ribosome starts in the cytosol 16–30 nm from the outer membrane, and every ribosome of the chain stays within 45 nm of it. After 300 failed starts a chain is placed untethered. Free (untranslated) mRNAs of these genes are not tethered.
  - **Held-out test:** the mitochondrial-fraction mRNA shares of Saint-Georges *et al.* 2008 (PLoS One 3:e2293; galactose) in `validation/mrna_localization.py`; not run on this build. The model is all-or-none per gene, while fractionation finds a median 43% of class I mRNAs on mitochondria; with one or two molecules per gene, a gene's share near mitochondria is a coarse number.
- **mRNAs translated on the ER:** polysomes of the secretome genes (signal sequence or transmembrane domain) whose translating ribosomes are enriched next to the translocon are tethered to the cortical ER the same way. The genes come from ER proximity-specific ribosome profiling in glucose (Jan, Williams & Weissman 2014 Science 346:1257521, Table S5: BirA–Sec63 with cycloheximide, enrichment above the 95th percentile of non-secretome genes, their definition; 873 genes). Seeds lie 16–30 nm from the ER membrane and at least 45 nm from the plasma membrane: the cortical ER's face towards the plasma membrane is a ~30 nm gap without room for ribosomes. 3,506 polysomes of 635 genes are tethered.
  - **Held-out test:** membrane-polysome enrichment per gene by fractionation in YPD (Chartron, Hunt & Frydman 2016 Nature 536:224, Supplementary Table 1) in `validation/mrna_localization.py`; not run on this build. Both methods ultimately reflect signal sequences and transmembrane domains, so a sequence rule would also score well. The ER tether was chosen with the ER ribosome density in view, so that density is partly tuned.
- **RAC on ribosomes:** the ribosome-associated complex (Zuo1–Ssz1; 60,415 copies) sits on the 60S subunit at the tunnel exit and is ribosome-bound in vivo, so every copy rides on a ribosome: 47,756 on polysome ribosomes, where its own sphere tree must clear the neighbouring ribosomes, and 12,659 on free ribosomes.
  - **Pose:** from the *C. thermophilum* 80S–RAC structure 7Z3N (RAC-1). Its rRNA is superposed on the library 4V88 by 4,558 sequence-aligned phosphates (median deviation 0.27 nm).
  - **Stand-in:** its Zuo1 and Ssz1 (58% and 47% identical to the yeast proteins) stand in for the yeast RAC. The yeast RAC structure 7X3K was deposited without its ribosome and, superposed on 7Z3N, would float off it (2.4 nm deviation; another state).
- **Asc1 and Stm1 (found by the PDB audit of section 5.2):** both are chains of the 80S structure 4V88, so they are booked to the ribosome (`ingredients.RIBO_EXTRA`) and not placed again as free proteins: Stm1 has fewer copies than there are ribosomes, so none is free; 48,500 Asc1 remain free. Stm1 sits in the mRNA channel of idle ribosomes (4V88 is from starved cells), so translating ribosomes are drawn with a protein they do not carry; a structure of a translating 80S is an open item of the audit.
- **Not placed on ribosomes:** NAC (Egd1–Egd2), Ssb, eEF3, eIF5A and eEF1A are free in the cytosol, and no tRNA is on a ribosome. Yeast structures exist for all but NAC (PDB audit); they are not built.
- **tRNAs (`pipeline/trna_species.py`):** one type per isoacceptor.
  - **Sequences:** the 275 nuclear tRNA genes of S288C in GtRNAdb (mature, introns removed; Chan & Lowe 2016 Nucleic Acids Res 44:D184) form 42 isoacceptors (anticodon families, initiator and elongator Met apart; two genes of undetermined identity are left out). Each is drawn as its most common sequence, with the 3′ CCA that yeast nuclear tRNA genes do not encode: 74–78 nt, and 85–87 nt for the class II tRNAs (Leu, Ser) with their long variable arm.
  - **Abundance:** the 2.31 million tRNAs (3.3 million for the population-mean cell, an assumption, times 0.7; section 2.2) are split by gene copies (tRNA levels follow gene copy number in growing yeast; Percudani *et al.* 1997 J Mol Biol 268:322). All are requested in the cytosol; 2.30 million are placed.
  - **Structures:** predicted with Boltz-2 (Passaro *et al.* 2025, bioRxiv; an AlphaFold3-like model; best of 5 samples), confidence 0.73–0.89. The predicted tRNA-Phe is within 1.2 Å P-atom RMSD of the crystal structure 1EHZ (not an independent test: 1EHZ is surely in Boltz-2's training data). Modified nucleosides are not modelled. Magnusson's viewer opens each model as an atomic model; this viewer offers atomic models only for PDB and AlphaFold DB entries.
- **Gene and position of each mRNA:** every thread carries its gene and the part it belongs to (5′ tail, the stretch through ribosome *k* of *n*, 3′ tail, or a free mRNA) in the build (`pipeline/polymer_annot.py`); Magnusson's viewer shows them on hover. This viewer names the threads "mRNA" only.

### 6.6 Ribosome assembly: pre-ribosomes and the rDNA

- **Pre-ribosomes:** 24,400 assembly intermediates in five stages, from the nucleolus to the cytoplasm (structures and counts in section 5.2). They are packed like other complexes in their compartments, except the 90S particles still attached to nascent transcripts (below).
- **rDNA:** about 150 tandem repeats of 9.1 kb on chromosome XII. Half of them (75) are active (psoralen accessibility; Dammann *et al.* 1995).
  - **Active genes:** nucleosome-depleted (Merz *et al.* 2008; later ChIP studies argue for unphased nucleosomes instead), with 50 RNA polymerase I complexes on the 6.7 kb 35S transcription unit, one every 134 bp (Miller spreads: 50 ± 20; French *et al.* 2003). At 60 nt/s this finishes about 2,000 transcripts per minute, the ribosome production rate.
  - **Geometry:** each gene is a persistent self-avoiding walk of polymerase sites, 45.6 nm of DNA apart, inside the nucleolus. The DNA (2 bp per bead) is a smooth spline through the sites and passes through each polymerase's cleft: Pol I is oriented by the DNA axis of the yeast Pol I elongation complex 5M3F, superposed on the library's Pol I (4C3I). The walks are not connected into the real tandem array.
  - **Nascent pre-rRNA:** one transcript per polymerase from its RNA exit, as long as the polymerase has transcribed (0–6.7 kb), threaded self-avoiding at 2 nt per bead (0.6 nm per bead, about the rise of base-paired RNA). About 70% of transcripts are cleaved at site A2 while still being made (Kos & Tollervey 2010): those keep only the part beyond A2. Uncleaved transcripts beyond A2 carry a 90S particle on their 5′ end (5′ETS and 18S inside it).
  - **Inactive repeats and the spacers of active ones:** nucleosomal chromatin in the nucleolus, 5,227 nucleosomes in persistent walks.
- **Result:** all 75 genes fit, with 3,750 Pol I (the rest are free in the nucleolus), 331 transcripts with a 90S (of 678 that should have one), and 56% of the nascent RNA placed. The number of active genes and their polymerases are per genome and do not scale with the cell, so the nucleolus is crowded: 170 µm of transcribed DNA in 0.47 µm³ puts gene axes about 50 nm apart, and threads that run out of room end early. Real nascent transcripts are compact RNPs, so they need less room than these threads.

### 6.7 Mitochondrial inner membrane

- **ATP synthase dimers:** 2,068 dimers sit in rows on the crista rims, built as 4,136 monomer units (two copies of the yeast monomer 8F39 arranged as in the cryo-ET dimer 4B2Q, dimer angle 83.5°). They fill the rim sites that fit (71% of 2,915 tried; 7,277 dimers were asked for). They hold 28% of the 14,555 ATP synthase copies placed; the other 10,419 are free monomers in the inner membrane. The separate ATP-synthase-dimer library type has 0 copies because the dimers are built from monomer units, not because no dimers are placed. The short cristae of glucose-grown cells (section 3.3) have little rim, so most ATP synthase is monomeric in the inner boundary membrane; in glucose cells ATP synthase is 2–3 times less abundant per mitochondrial mass than in respiring cells (Klecker & Westermann 2021, citing Di Bartolomeo *et al.* 2020); the model's copy number is PaxDb's (section 2.1).
  - **Placement:** in rows along the crista rims, every 13 nm (assumed spacing). The residue test of each rim site uses only the geometry near its crista.
  - **Missing subunits:** 8F39 lacks the dimer-specific subunits e and k.
- **Respiratory supercomplexes:** not built; the shared rules have no supercomplex entry. Complexes III (7,152 copies, 8YIO), IV (3,830, 9ETZ) and II (3,059) are separate Complex Portal complexes. Magnusson's model builds complex IV into III₂IV₂ supercomplexes (6HU9).
- **A crowded inner membrane:** the inner membrane has 13.6 µm² for 280,500 requested membrane-protein copies and holds 97.9% of them. Membrane regions are not thinned (section 8.2).
- **Mitoribosomes:** in yeast the vast majority of mitoribosomes are tethered to the inner membrane, exit tunnel towards it, through Mba1 and the 21S rRNA expansion segment 96-ES1 (cryo-ET; Pfeffer *et al.* 2015 Nat Commun 6:6019). Magnusson's model places 74S monosomes (9HM0) on the inner membrane in that pose. The shared rules of this build have no tethered monosome: the 54S and 37S subunits are Complex Portal complexes (8UXA, 1,503 copies; 9HM0, 1,612) packed free in the matrix.
- **mtDNA nucleoids:** a haploid cell in glucose has 1.2–1.35 nucleoids per µm of tubule, about 0.8 µm apart, with one within 0.5 µm of 69% of the tubule tips (Osman *et al.* 2015), and about 21 ± 4 copies of the 85.8 kb genome per haploid cell in YPD (Göke *et al.* 2020), about 0.45 per fL of cell (Seel *et al.* 2023; both W303). The geometry chooses the sites (1.27 per µm of tubule, near tips first, at least 550 nm apart and 250 nm from branch points, off the axis towards the inner boundary membrane), and no crista starts within 110 nm of one: a nucleoid is a compact body in crista-free matrix (size from Göke *et al.* 2020; position by analogy with mammalian cryo-ET, Kukat *et al.* 2015; no yeast EM places nucleoids relative to cristae). 14 nucleoids hold 15 genome copies (0.45 per fL × 34 fL; 1–2 per nucleoid), 1.27 Mb of DNA drawn at 2 bp per bead.
  - **Walks:** each nucleoid is a cluster of 5 kb loops, self-avoiding walks (10 bp per 3.4 nm step) that start near the nucleoid centre and are drawn back to it. Ninety percent of each nucleoid's DNA lies within 53 nm (median) of its centre.
  - **Abf2:** the packaging protein (35,600 copies) is packed free in the matrix.
- **Not modelled:** III₂IV₁ supercomplexes, confinement of supercomplexes to the flat crista membranes, and mitochondrial polysomes.

### 6.8 Eisosomes

- **Structure:** the near-native Pil1 and Lsp1 lattices of Kefauver *et al.* 2024 (8QB7, 8QB8). These were solved on eisosome tubules isolated from yeast plasma membranes, with the membrane lipids still bound.
- **Lattice:** the seven dimers of each entry are related by screw operations about the tube axis (0.03 nm rms). Two of them span the lattice: 13.6° with −4.0 nm along the axis, and −37.7° with −3.1 nm. That gives 44.8 nm² per dimer at the coat's mid-radius.
- **Membrane:** the amphipathic helix (residues 39–48) sits 11.5 nm from the tube axis. Taking it as 1.3 nm above the bilayer midplane (assumption: an interfacial helix in the cytoplasmic leaflet) puts the midplane at 10.2 nm, which is the furrow-bottom radius in section 3.2.
- **Coat:** whole dimers on the half-cylinder bottom of each furrow, within ±60° of its lowest line, so that no dimer runs onto the flat walls. The lattice phase is random per furrow. Each site holds a Pil1 or an Lsp1 dimer in proportion to the pools; the two lattices are nearly identical. The number of coat dimers is set by the furrow sites, not by the inventory.
- **Result:** 3,671 dimers on 22 furrows (1,977 Pil1 and 1,694 Lsp1 dimers; 167 per furrow). That is about 7% of the cell's Pil1 (3,954 of 53,557) and Lsp1 (3,388 of 47,118). The rest is packed as Pil1 14-mers (3,218) and Lsp1 dimers (21,522) scattered on the plasma membrane. At about 2,500 molecules per eisosome (unchecked), the measured copy numbers imply coats much larger than one half-pipe 300 nm long: longer furrows, coated walls, or a cytosolic pool.
- **MCC membrane proteins:** the furrows are the membrane compartment of Can1 (MCC). Its tetraspanning markers Sur7 and Nce102 are concentrated there (Malínská *et al.* 2003; Grossmann *et al.* 2008). 80% of their copies (assumption) go onto the flat furrow walls, oriented like other plasma-membrane proteins, as many as fit: all 15,616 Nce102 and 10,591 Sur7 asked for (26,207) fit in the furrows. The rest stay in the rest of the plasma membrane.
- **Not built:** Can1 and other transporters that move in and out of the MCC with conditions; PI(4,5)P₂ or sterol enrichment in the furrows; the stretched state of the lattice.

### 6.9 Cvt complex

- **What it is:** the cytoplasm-to-vacuole targeting cargo of growing cells. Precursor aminopeptidase I (prApe1) dodecamers assemble through their propeptides into one large complex with α-mannosidase Ams1, coated by the receptor Atg19. It waits at the vacuole to be wrapped into a Cvt vesicle of about 150 nm (Baba *et al.* 1997; Lynch-Day & Klionsky 2010).
- **Built:** one cluster in the cytosol, 40 nm from the vacuole. It holds half of the Ape1 dodecamers (the library 12-mer 5JGF; the propeptides are not resolved) and half of the Ams1 dimers. Both halves are an assumption for the share still in precursor form. They are packed at random to 35% volume fraction, with all Atg19 on the surface.
- **Result:** radius 75 nm (150 nm across, the size of a Cvt vesicle), 226 Ape1 dodecamers, no Ams1 (this build assembles Ams1 as a tetramer, 5JM0, which the builder does not take), 234 Atg19. The other half of Ape1 stays in the vacuole as mature enzyme.

### 6.10 Nucleus–vacuole junction

- **What it is:** where the vacuole lies against the nucleus, the outer-nuclear-membrane protein Nvj1 binds Vac8 on the vacuolar membrane (Pan *et al.* 2000 Mol Biol Cell 11:2445).
- **Built:** all 518 Nvj1, each with one Vac8, as the Vac8–Nvj1 crystal structure 5XJG (Jeong *et al.* 2017 PNAS 114:E4539). They sit on the cytoplasmic face of the vacuolar membrane wherever it is within 45 nm of the outer nuclear membrane: 1.22 µm².
- **No pores:** the envelope of the junction carries no nuclear pore (section 6.1). Vac8 is against the membrane (its palmitoylated N-terminus is not resolved), with the Nvj1 fragment towards the nucleus.
- **Not drawn:** Nvj1's transmembrane anchor and linker, which are not resolved.

## 7. Procedural content (generated in the browser)

Lipids are generated deterministically, seeded by tile and element, near the camera. They are not stored coordinates and do not count in the densities.

- **Lipids:**
  - **Where:** on the membrane meshes of the tiles in and next to the cut slab, near the camera.
  - **Packing:** 0.65 nm² per lipid per leaflet (one leaflet on lipid droplets).
  - **Composition per membrane** (Zinser *et al.* 1991 J Bacteriol 173:2026, isolated organelle membranes): phospholipid classes (PC, PE, PI, PS, PA, cardiolipin, other) from their Table 5 and ergosterol from the ergosterol : phospholipid ratios of their Table 4. ER: light microsomes; Golgi/endosomes: secretory vesicles; nuclear envelope: nuclei; lipid-droplet monolayer: ER phospholipids without sterol. Examples: inner mitochondrial membrane 12% cardiolipin, outer 6%; plasma membrane 33% of phospholipid PS; ER 41% PC and 21% ergosterol.
  - **Plasma membrane:** ergosterol 40 mol% (assumption; the measured ratio of 3.3 would mean 77 mol%, more than a bilayer holds). Magnusson's viewer draws its leaflets asymmetric (consensus: PS in the cytoplasmic leaflet, PE 80% there, sphingolipids, in "other", in the exoplasmic leaflet); this viewer draws both leaflets of every membrane with the membrane's composition.
  - **Caveats:** mitochondria, microsomes and peroxisomes were isolated from lactate- or oleate-grown cells, the others from YPD; fractions carry some cross-contamination.
  - **Masking:** lipids within 0.95 nm of a protein bead are removed.
  - **In the viewer:** clicking a lipid names its membrane and leaflet and lists the membrane's composition.
- **Not drawn in this viewer:** Magnusson's viewer also generates the cell-wall polysaccharides and vacuolar polyphosphate. Its wall has an inner β-1,3-glucan layer of semi-flexible chains (0.018 beads/nm³) and an outer mannan layer of branched brushes on the mannoproteins, set to about 20% of cell dry mass, with chitin at 1.5% of the wall (Klis *et al.* 2002), half of it (an assumption) as microfibrils in the bud-scar rim. Its vacuole holds polyphosphate at 300 mM of phosphate units in the lumen (an assumption; "hundreds of millimolar", Bru *et al.* 2025 eLife 14:RP108181), as short linear chains around 24 units (Christ *et al.* 2020). In this viewer the wall appears as its two layers on cut faces, with the packed wall proteins, and the vacuole lumen holds only its packed proteins.
- **Motion (the Motion setting; off by default):** illustrative animation, not molecular dynamics. Nothing is simulated and neighbouring molecules are not checked for collisions while they move.
  - **Wobble and flexing:** a small rigid-body wobble whose amplitude falls with molecular size (about 0.35 nm translation for small proteins). Membrane proteins move only within the bilayer and rotate only about the membrane normal. Residues with low pLDDT flex by up to 0.45 nm. Polymer threads (mRNA, DNA, nascent RNA, FG repeats) wiggle along their length.
  - **Static:** actin filaments, microtubules, nuclear pores, nucleosomes and eisosome coats stay still, so that their assemblies stay intact.

## 8. Packing

### 8.1 Spatial decomposition

- **Tiles:** the cell is cut into 500 nm cubic tiles; 490 of them lie near the cell.
- **Copies per tile:** each species' expected copy number per compartment is split over tiles in proportion to the compartment's volume (or membrane area) in each tile (the large-scale organisation of section 8.4 is off). A multinomial draw with stochastic rounding conserves the cell totals.
- **Concentrations:** total macromolecular crowding and the composition are uniform within each compartment, up to the random draw.

### 8.2 Algorithm

Random sequential addition (RSA) in each tile, in rounds by size class. The packing runs in the shared pipeline with the packer preset shared with the human cell (`unified_v1`): 6 rounds by size class, one squeeze in under-filled tiles, no thinning and no shell cap, 200 trials per copy and a stop after 25 failures in a row (×10 and ×16 in thin lumens), and the library's own packing shapes. Magnusson's packer additionally caps the membrane-face shells at the cytosol's crowding and thins over-full regions by a factor measured on pilot tiles; this build does neither: every region is asked for its inventory copies, and the shortfall is reported (section 8.3).

**Placement:**
- **Rounds:** every tile is visited in 6 rounds. Round 0 places the membrane proteins and the largest soluble species; later rounds place smaller size classes, split by bounding radius so that each class holds about the same requested sphere volume (thresholds 11.7, 8.0, 6.6, 5.6 and 4.8 nm). Each round packs the tiles in the 8 checkerboard passes below, in the reverse pass order in every second round, so that each tile is as often ahead of a neighbour as behind it. Within a round, molecules go in by decreasing size.
- **Soluble molecules:** a uniformly random position in the target compartment and a uniformly random orientation (no partner placement; section 8.4).
- **Membrane proteins:** projected onto the exact membrane surface, with their membrane normal along the local surface normal and a random spin about it.
- **Flat alignment:** in thin lumens and membrane shells (ER lumen, matrix, intermembrane space, Golgi lumen and the peripheral shells) half of the trials align the molecule's flattest principal axis with the normal of the bounding membrane.
- **Ribosome exclusion:** no ribosome or late pre-ribosome is packed within 90 nm of the endocytic sites (the space of the actin patches).
- **Squeeze relaxation:** RSA jams at roughly 35–40% sphere-tree volume fraction, short of cellular crowding. In the last round, in tiles placed below 98% by mass, the copies that did not fit are inserted at random positions in their compartment (at most 15% of the tile's soluble molecules, on a 3 nm search grid; one round).
  - **Relaxation:** all soluble molecules of the tile are then relaxed as rigid bodies for 60 iterations. Overlapping spheres of different molecules push each other apart (translation and a small rotation per molecule, at most 0.6 nm and 0.06 rad per iteration). Spheres crossing a membrane or leaving their compartment are pushed back along the membrane's distance gradient, and centres stay in the tile.
  - **Fixed:** membrane proteins, pre-placed structures and finished neighbour tiles do not move.
  - **Acceptance:** the configuration is then made exact again. Molecules are accepted one by one, previously placed ones first, only if they overlap nothing accepted so far and lie in their compartment, as in RSA. The result is kept only if the tile's placed mass does not drop.
  - Copies that still don't fit are left out.

**Collision checks:**
- **Packing shapes:** the library's adaptive sphere trees: k-means clusters of 30, 15, 8 or 5 residues per sphere, the coarsest whose union is at most 2.5 times the volume of the explicit residues (assemblies of more than 20,000 residues: 40 per sphere), plus the disorder blobs (section 5.1).
- **Compartments:** a copy must lie entirely within its compartment and clear of membranes, which are treated as 2 nm half-thickness slabs.

**Parallelism:**
- **Phases:** in each round, tiles are packed in 8 checkerboard passes, so neighbouring tiles are never packed simultaneously. A tile packed in a later round reads back what earlier rounds placed in it and its neighbours.
- **Halos:** each tile sees the already placed molecules of its neighbours through a halo (35.6 nm: the largest bounding radius plus 1 nm).
- **Obstacles:** the pre-placed structures of section 6 are fixed obstacles.

### 8.3 Consequences

- **The density is not an equilibrium value.** RSA jams at lower density than real cytoplasm, and the outcome depends on insertion order; the squeeze relaxation (section 8.2) pushes past the jamming limit but is not an equilibrium either. Where the requested copies exceed what fits, the shortfall is reported, not hidden; no region is thinned before packing.
- **No tile seams.** The density of packed molecules within 10 nm of a tile face is 0.98 of the tile interior's (0.95–1.01 over the 8 pass classes; pipeline seam index).
- **Membrane-face shells:** 1–7.5% of the sampled packed copies of each membrane-face shell lie partly outside it by the pipeline's containment check (lipid droplets 7.5%, Golgi face 6.3%, vacuole 3.5%, nuclear envelope 3.0%, ER and plasma membrane 1.1–1.3%). Over all sampled packed molecules (300 tiles) that is 1,145 per million, all in these shells, none in volumes or membranes.
- **The shortfall is concentrated in a few regions.** Placed copies are 98.3% of the packing request and 97.4% of its mass (`validate/placement.json`, suite C10; the request is the inventory less 14,700 copies without a structure or a membrane). The cytosol (99.0%) and nucleoplasm (98.0%) fit nearly everything. The matrix holds 96.6% of its copies at a macromolecular density of 206 mg/mL (201 mg/mL of protein). The nucleolus, not thinned, holds 74.7% of its copies (73.7% of its mass). Other shortfalls: the peroxisomal membrane (77.9%), the cytosolic faces of the lipid droplets (83.6%) and of the Golgi/endosomes (86.9%, uncapped), the ER face (98.2%) and the mitochondrial inner membrane (97.9%; section 6.7). 59 species are placed at under half of their copies, most of them in the nucleolus and on the Golgi face.
- **No interaction-driven organisation.** The organisation layer of section 8.4 is off, so within its compartment every molecule is placed at random. There are no explicit condensates.

### 8.4 Organisation from association data (not used in this build)

Uniform random placement is itself an assumption: that proteins have no spatial organisation beyond their compartment. Magnusson's model can replace it with a weak, data-driven organisation at two scales, which never moves a protein out of its compartment (`pipeline/organisation.py`):
- **Large scale:** species' densities over the tiles co-vary with the similarity of their STRING v12 network neighbourhoods (personalized PageRank profiles), so network neighbours are co-enriched in the same places while total crowding stays uniform.
- **Small scale:** a share of copies is placed next to an interaction partner: pairs scored by in-house AlphaFold 3 pool predictions (contact partners) or close network neighbours (loose partners), with assumed strengths.

Neither scale is calibrated against measured protein positions. **The layer is switched off in this build** (`pack.organisation.enabled: false` in the build configuration): species are spread over the tiles in proportion to compartment volume or membrane area and placed at random within them, and the viewer's colouring by interaction module is not available.

## 9. Validation

| Check | Result |
|---|---|
| Clashes | Pipeline check (library sphere trees, 0.5 nm) on the packed molecules of 300 sampled tiles: no clash among 19.5 M packed molecules, nor between them and the pre-placed structures or mRNA. Pre-placed structures are built, not packed, and can overlap each other locally (200,830 pre-placed pairs in the sample). The engine's residue-bead check (beads of different molecules closer than 0.3 nm) was not run on this build |
| Containment (beads outside their compartment) | 1,145 per million sampled packed instances (pipeline check, 0.5 nm, 300 sampled tiles), all in membrane-face shells (section 8.3), none in volumes or membranes. Relaxed molecules sit against compartment walls, and the packer tests packing shapes, not residue beads |
| Membrane-protein orientation vs local surface normal | median 0.0°, 99.97% of 1.18 million sampled within 1° (99th percentile 0.11°) |
| Placed / requested copies | 98.3% of the copies requested by the packer (97.4% by mass; pre-placed structures not included). Lowest by mass: nucleolus 73.7% (not thinned), Golgi/endosome cytosolic face 76.5%, lipid-droplet cytosolic face 80.6%, peroxisomal membrane 81.8%, ER cytosolic face 88.8%, matrix 96.6%, nucleoplasm 97.2%, inner mitochondrial membrane 98.3%, intermembrane space 99.1% |
| Placement checks | pipeline suite: 59 species (of 4,973 with at least 100 requested copies) have less than half of their copies placed; tile seam index 0.98 (0.95–1.01 by pass class) |
| Copy ledger | every inventory copy is packed, pre-placed or reported as not requested (12,613 transmembrane copies without a membrane and 2,068 without a structure, 0.0013 pg); unexplained mass 4.7 × 10⁻⁵ of the pack-table mass (limit 10⁻⁴); assembly mass balance passes (0.075 pg of logged raises, nothing dropped) |
| Protein scale against counted structures (`validation/anchors.py`; check) | At 3.5 pg: core histones 0.95 of what the nucleosomes need (H3 0.71, H2A 0.86, H4 1.05, H2B 1.48); scaffold and FG nucleoporins a median 1.40 times what 93 pores need (10th–90th percentile 1.03–2.22); mature ribosomes (210,960) 1.05–1.13 times the 187,000–200,000 counted from rRNA. Each anchor alone would put the protein total at 3.7, 2.5 and 3.0–3.2 pg. The outer kinetochore (Ndc80 complex 6.5–9.9 times its 8 per kinetochore) is not an anchor: these proteins have soluble pools |

### 9.1 Validation against independent data

These checks use data that never entered the model, with held-out splits fixed before any tuning (`validation/splits.py`: proteins by a hash of the ORF name, half dev and half test; diffusion measurements by a hash of the paper's DOI). Rules were tuned on dev only. Code: `validation/` of the engine and the pipeline's validation suite. The localisation and copy-number tests below ran in the pipeline's suite on this build; the engine's chromatin, ribosome, mRNA and image tests were run afterwards, unchanged, on this build's files (`data/derived/yeast_v10chr_validation`). The membrane-proteomics test was not run on this build.

**Localization** (`validation/localization.py`; pipeline suite C1). The model's compartment shares are compared with genome-wide localization that does not come from the C-terminal GFP collection behind CYCLoPs and Huh *et al.* (2003): the N-terminally tagged SWAT library under its native promoter and under the NOP1 promoter (Weill *et al.* 2018) and organelle spatial proteomics (hyperLOPIT; Nightingale *et al.* 2019). Classes: cytosol, nucleus, nucleolus, ER and nuclear envelope, mitochondrion, Golgi/endosome, vacuole, cell periphery, peroxisome, lipid droplet; SWAT "punctate" counts as Golgi/endosome, peroxisome or lipid droplet. A protein agrees when the class holding most of its copies is among the reference calls (top-1).

| Reference (test half) | Proteins | Top-1, inventory shares | Top-1, placed copies |
|---|---|---|---|
| SWAT, native promoter | 1,715 | 66.3% | 66.7% |
| SWAT, NOP1 promoter | 2,614 | 74.3% | 74.5% |
| hyperLOPIT (assigned proteins only) | 468 | 84.6% | 85.2% |

- **Placed copies.** Packing shortfalls hardly change the comparison.
- **Ceiling.** The references disagree with each other: SWAT (native) and CYCLoPs share a class for only 74% of the proteins both cover. Agreement with CYCLoPs, an input, is a fit (82% top-1), not a test.
- **Concentration instead of copies.** Scoring by the compartment of highest concentration (shares divided by volumes) agreed worse with every reference (it over-calls the small compartments), so copies are the primary measure.
- **Not adopted:** membrane association of soluble proteins from lipid anchors (myristoyl, palmitoyl, prenyl; UniProt) or membrane-binding domains (PH, PX, FYVE, C2, BAR, ENTH; InterPro, and lipid-array hits of Gallego *et al.* 2010). A bound fraction for domain proteins made dev agreement worse: most of them image as cytosolic. Lipid anchors did not improve test agreement, so the rule is switched off (`membrane_anchor.py`, `BOUND_F = 0`).

**Organelle-membrane proteomics** (`validation/membrane_proteomics.py`; not run on this build). Proteins found in purified or enriched membrane fractions (plasma membrane, vacuolar membrane, mitochondrial outer membrane, Golgi, tubular ER, peroxisomes, lipid droplets; references in section 12.2) are compared with the compartment holding most of each protein's copies. In Magnusson's model this test found three rule errors that are corrected in the localisation rules (section 4.2): C-terminally prenylated Rab and Rho GTPases left in the cytosol by the C-terminal GFP data, contaminant calls of Vögtle 2017 placing plasma-membrane proteins in mitochondria, and the alphabetical order of GO terms used as a rank. Known remaining cases: Ypt52 and Ykt6 on the plasma membrane (UniProt's "Cell membrane" for Rabs is a curator default), Cbr1 on the plasma membrane (it is in the ER and the outer membrane), Rho5 and the septins in the cytosol.

**Metabolism** (`validation/metabolism.py`; data in `pipeline/data/validation/literature/metabolism/README.md`, every number read in its source). The model has no metabolites, but its enzyme copies must carry the cell's metabolic flux, and the metabolites' mass and osmotic pressure bear on its densities and on the turgor used in the endocytosis simulations.
- **Glycolytic enzymes against flux.** The net fluxes of Park *et al.* 2016 (minimal glucose, per cell water) are scaled to the model cell's water (0.8 × 34 fL; the factor follows from Park's 56 fL of water in a cell with 19 pg of dry mass, so it is derived, not measured for this cell). Divided by the inventory copies of each step's isoenzymes, they give the turnover each enzyme molecule needs. Chen & Nielsen 2021 measured that turnover (k_app) in glucose batch from their own fluxes and proteomics. For 10 steps the model needs 0.42–2.4 times the measured k_app (median 0.95; upper glycolysis HXK, PGI and FBA 0.4–0.6, i.e. the model has about twice the copies per flux; GAPDH 2.4). Copies times the highest k_app measured over 26 conditions (k_max) cover the flux at every step except PGK (0.87: k_max of PGK is its glucose-batch value). So the copy numbers of glycolysis are consistent with the measured flux to within the spread between proteomics data sets. PFK has no k_app in the table.
- **Census.** Park's 79 measured metabolites sum to 233 mM of cell water: 3.8 × 10⁹ molecules and 1.1 pg in the model cell, 41 g/L against 129 g/L of protein, about 2.6% of the water by volume. Amino acids are 152 mM, of which 58 mM arginine, lysine, ornithine and citrulline, which in yeast are mostly in the vacuole (Park's values are whole-cell). ATP 1.93 mM is 3.2 × 10⁷ molecules. Glucose uptake is 1.9 × 10⁷ molecules per second, so the ATP pool turns over in about a second.
- **Osmotic pressure.** Metabolites (0.233 Osm), K⁺ (0.197 M; Masaryk & Sychrová 2022, measured in medium with 100 mM KCl) and phosphate (0.049 M, a literature value in Park) give about 0.48 Osm; the minimal medium about 0.25 Osm (YNB salts and 2% glucose, counted as fully dissociated; unchecked composition). The ideal van 't Hoff difference is 0.44–0.57 MPa, without and with phosphate. Turgor measured by AFM is 0.21 ± 0.05 MPa (Goldenbogen *et al.* 2016) and from volume changes 0.6 ± 0.2 MPa (Schaber *et al.* 2010). The estimate is an upper bound (ideal solutions, the vacuole's own solutes not separated, the K⁺ value from a high-K⁺ medium); it sits with the higher measurement. This is the turgor the endocytosis force budget is most sensitive to (endocytosis sub-project, `subprojects/endocytosis_results/README.md`, result 8).
- **Not done:** metabolites are not placed as particles (3.8 × 10⁹ molecules), and no flux model runs on the structure.

**Nucleus against cytoplasm from raw images** (`validation/image_nc.py`; a test on pixels rather than on published calls). The C-terminal SWAT library re-imaged for YeastRGB (Dubreuil *et al.* 2019; library: Meurer *et al.* 2018): mNeonGreen fusions under the native promoter, every strain with the envelope marker Nup49-mCherry, 6,145 strains with up to 225 single-cell crops each (9.7 GB of 16-bit images). Per cell the nucleus is segmented from the marker and the nuclear/cytoplasmic intensity ratio measured; the segmentation and thresholds were fixed on four strains before the comparison. Blur compresses the measured ratios, so ranks are compared.
- **Result (test half, 535 proteins):** Spearman 0.81 between the model's and the measured nuclear/cytoplasmic concentration ratio; proteins the model puts in the nucleus are separated from those it puts in the cytosol with AUROC 0.99.
- **How independent:** the images are not an input. The nucleus rule (section 4.2) was tuned with CYCLoPs scores of the other half of the proteins, also C-terminal fusions, so tag artefacts shared by C-terminal fusions would not show.
- **Abundance (check):** the mean cellular intensity of 4,886 strains against the model's copies per cell, Spearman 0.74 (0.81 over the brightest 70%).

**Copy numbers** (`validation/copy_numbers.py`; check). The model's copies are a median 1.25 times those of the mass-spectrometric proteome of Das *et al.* 2026 in glucose (Spearman 0.81; 45% within 2-fold) and 0.38 times the unified data set of Ho *et al.* 2018 (Spearman 0.93). The two data sets differ from each other by a median factor of 3.3, and both are culture averages.

**Diffusion** (`validation/diffusion.py`; Table S10): a literature table of 93 measurements from 25 papers, every value quoted from the paper (`pipeline/data/validation/diffusion_measurements.tsv`); in-vivo values of soluble molecules in unstressed cells form the benchmark (free GFP and tandem GFPs, tagged cytoplasmic and nuclear proteins, 40 nm GEM particles; 39 absolute values and 13 within-paper ratios). Free GFP alone ranges from 8.7 to 21 µm²/s between laboratories and methods, so the benchmark has absolute tracer anchors and, separately, ratios of a molecule to the same paper's free tracer. The model predicts each diffusion coefficient from the molecule's hydrodynamic radius (Stokes–Einstein) and a size-dependent crowding factor measured by Brownian dynamics of packed boxes cut from this build (22 boxes: 8 of cytosol, 120 nm, volume fraction 0.214; 8 of nucleoplasm, 100 nm, 0.182; 3 ER and 3 matrix), run offline on a GPU, not in the viewer. On the held-out papers (15 absolute values and 5 ratios):

| Model | Ratio RMSE (log10) | Absolute RMSE (log10) |
|---|---|---|
| Stokes–Einstein + crowding from Brownian dynamics of this build's boxes | **0.09** | **0.20** |
| The crowding law shared with the human cell (unified) | 0.16 | 0.37 |

The unified law over-predicts diffusion in the nucleoplasm (mean signed error +0.63 log10 on 3 test values). The Brownian-dynamics forces are summed with floating-point atomic additions whose order changes between runs, so these scores spread between reruns of the same configuration.

### 9.2 Seed replicates of Magnusson's model

Magnusson's model (engine commit 1c5e87f, not this build's pipeline) was built at master seeds 0, 1 and 2 (`YC_SEED`; organelle layout, builders, packing and the mRNA draw change, the cell outline, nucleus and vacuole do not). Of 2,415 numeric results of the validation files, 1,607 are identical in all three (inputs and seed-independent parts). The replicates show how much one realisation moves each measure:

| Result | seed 0 | seed 1 | seed 2 | mean ± SD | measured |
| --- | --- | --- | --- | --- | --- |
| placed share | 0.990 | 0.990 | 0.991 | 0.990 ± 0.000 |  |
| species < 50% placed | 15 | 11 | 11 | 12.3 ± 2.3 |  |
| seam: tile faces (all) | 0.418 | 0.417 | 0.418 | 0.418 ± 0.001 |  |
| ribosomes uM | 20.832 | 20.870 | 20.859 | 20.854 ± 0.020 | 23 (cryo-ET) |
| in chains | 0.567 | 0.568 | 0.568 | 0.568 ± 0.000 | 0.82–0.85 (profiles) |
| tight pairs | 0.088 | 0.090 | 0.089 | 0.089 ± 0.001 | 0.145–0.186 (cryo-ET) |
| collided | 0.033 | 0.034 | 0.033 | 0.033 ± 0.000 | 0.058 (disome profiling) |
| free mRNA | 0.302 | 0.296 | 0.300 | 0.299 ± 0.003 |  |
| Riba rho | 0.665 | 0.640 | 0.606 | 0.637 ± 0.029 |  |
| Hi-C cis | 0.429 | 0.497 | 0.453 | 0.460 ± 0.035 |  |
| Hi-C cis ICE | 0.499 | 0.552 | 0.510 | 0.520 ± 0.028 | 0.39–0.51 (two maps, balanced) |
| Hi-C P(s) ICE | -1.088 | -1.089 | -1.118 | -1.098 ± 0.017 | −1.07 to −1.35 |
| mito mRNA spearman | 0.373 | 0.427 | 0.429 | 0.410 ± 0.032 |  |
| mito mRNA AUROC | 0.648 | 0.660 | 0.661 | 0.656 ± 0.007 |  |
| ER mRNA spearman | 0.351 | 0.350 | 0.333 | 0.345 ± 0.010 |  |
| ER mRNA AUROC | 0.901 | 0.899 | 0.897 | 0.899 ± 0.002 |  |
| loc SWAT native | 0.667 | 0.667 | 0.667 | 0.667 ± 0.000 |  |
| loc SWAT NOP1 | 0.743 | 0.743 | 0.742 | 0.743 ± 0.000 |  |
| loc hyperLOPIT | 0.848 | 0.848 | 0.848 | 0.848 ± 0.000 |  |
| PCA proximity AUROC | 0.813 | 0.818 | 0.815 | 0.815 ± 0.003 |  |
| image N/C spearman | 0.806 | 0.809 | 0.806 | 0.807 ± 0.001 |  |
| diffusion test RMSE | 0.207 | 0.212 | 0.212 | 0.210 ± 0.003 |  |
| tRNA genes near nucleolus | 0.233 | 0.273 | 0.273 | 0.259 ± 0.023 | 0.52 (SUP53, FISH) |
| SUP53 to nucleolus nm | 517 | 287 | 275 | 360 ± 136 |  |

## 10. Densities, mass and volume fractions

### 10.1 Macromolecular densities

Densities are the mass of placed molecules per compartment volume (pipeline density check, `validate/densities.json`). The macromolecular density counts protein plus the RNA and DNA of the placed complexes and pre-placed structures (ribosomes, pre-ribosomes, tRNAs, nucleosomes and their DNA, mRNA); the protein-only density counts protein mass alone. Lipids, polysaccharides and small molecules are not counted.

| Compartment | Macromolecular (mg/mL) | Protein only (mg/mL) |
|---|---|---|
| Cytosol | 183.8 | 147.1 |
| Nucleoplasm | 148.1 | 142.1 |
| Nucleolus | 195.1 | 169.7 |
| Mitochondrial matrix | 205.8 | 201.3 |
| Mitochondrial intermembrane space | 84.6 | 84.6 |
| ER lumen | 23.2 | 23.2 |
| Golgi / endosome lumen | 2.6 | 2.6 |
| Peroxisomes | 124.2 | 124.2 |
| Vacuole lumen | 1.3 | 1.3 |

The nucleus-to-cytosol ratio is 0.85 for macromolecules and 0.97 for protein: most of the cytosol's nucleic acid is ribosomal RNA (about 37 mg/mL). The cell volume was chosen so that the cytosol keeps a macromolecular density near 170 mg/mL (section 3.1); this build is at 184 mg/mL.

- **Organelle lumens:** the vacuole and Golgi/endosome lumens hold only proteins that can reach them (signal peptide or Cvt cargo; section 4.4); their coat and peripheral proteins are counted in the cytosol, whose shells on the organelle faces they occupy. The low lumenal densities do not include glycans, cargo in transit or vacuolar polyphosphate.
- **Dry volume fraction:** with partial specific volumes of 0.73 mL/g for protein and 0.55 mL/g for nucleic acid, about 12.8% in the cytosol and 10.7% in the nucleoplasm.
- **Hydrated volume fraction:** with a hydration shell of about 0.3–0.4 g water per g, the hydrated volume fraction is roughly 1.5× the dry one: about 19% in the cytosol.
- **Excluded volume:** the volume excluded to a diffusing particle is larger still, and grows with the particle's size. It can be computed from the coordinates as accessible volume versus probe radius; this has not been done.

### 10.2 Whole-cell totals

| Quantity | Value |
|---|---|
| Protein in the inventory | 3.50 pg |
| Protein placed (protein mass) | 3.49 pg |
| Macromolecules placed (macromolecular mass, structural units) | 4.14 pg, of which about 0.64 pg is nucleic acid in the placed structures (rRNA 0.60 pg) |
| mRNA | about 0.03 pg (47.2 million nucleotides) |

Placed protein mass equals the inventory to within 0.3%: copies that did not fit (the packer placed 3.34 of the 3.43 pg it was asked for; mostly nucleolus, Golgi face and mitochondria) and dropped copies (12,600 transmembrane copies without a membrane and 2,068 without a structure) are offset by subunit copies raised to complete complexes (0.075 pg; section 5.2).

### 10.3 Comparison with dry-mass measurements

Measured cytoplasmic dry-mass densities are around 200 mg/mL. These are rough estimates of all components, averaged over the cytoplasm (cytosol plus organelles, excluding the vacuole):

| Component | Estimate (mg/mL) | Basis |
|---|---|---|
| Macromolecules as placed | about 174 (protein alone about 143) | This model (cytosol 184, nucleoplasm 148, nucleolus 195, matrix 206 and the other lumens; volume-weighted over the cytoplasm without the vacuole) |
| Lipids of internal membranes and lipid droplets | about 25 | 116 µm² of internal membrane (section 3.2) and 0.11 µm³ of lipid droplets: about 0.55 pg of lipid in 22.5 µm³ of cytoplasm (estimate) |
| Small molecules and ions | probably 30–40 | Free amino acids, nucleotides, glutathione, sugar phosphates, phosphate and K⁺, a few hundred mM in total |
| Glycogen and trehalose | low in log phase on glucose | Can exceed 10% of dry weight after the diauxic shift |

Together these give about 230–240 mg/mL. Refractive-index tomography of wild-type cells in glucose gives about 205–225 mg/mL with the vacuole excluded (Kunzi *et al.* 2026, a preprint; read from their Fig. 1B). The same study's whole-cell protein concentration, 71 mg/mL by Bradford assay normalised to the Coulter volume, is lower than the model's 103 mg/mL (3.5 pg in 34 µm³). **An unresolved conflict:** the dry-mass measurements would be matched by the same 3.5 pg in a cell of about 36–38 µm³, while the ribosome concentration measured by cryo-ET (23 µM) asks for a smaller cytosol, about 26 µm³ of cell at this composition; this build has 18.4 µM of cytosolic ribosomes. The cell volume was set by keeping the cytosolic density, not by either measurement. The small-molecule estimate is the least certain term.

## 11. Known limitations

| Area | Limitation |
|---|---|
| Physics | Static packing (random sequential addition): no physical interactions or dynamics and random orientations. The optional motion is illustrative (section 7). |
| Replicates | Numbers in this document come from one build at master seed 0; the GPU diffusion runs also vary between reruns (section 9.1). Seed replicates of Magnusson's model (section 9.2) give the spread of the measures: robust (standard deviation at most 0.003) are the placed share, ribosome concentration, ribosomes in chains, free mRNAs, localization top-1, proximity and image tests, the diffusion test and the ER mRNA AUROC; seed-sensitive are the Hi-C cis share, the mitochondrial mRNA test, ribosomes per mRNA against Riba, tRNA genes near the nucleolus and above all single-gene distances (SUP53 to the nucleolus 275–517 nm). A difference between two realisations smaller than these spreads is not evidence for a change. |
| Organisation | None: within its compartment every molecule is placed at random (section 8.4). |
| Abundances | About 2-fold per-protein uncertainty. The proteome total is set to 3.5 pg for one unbudded G1 cell, between the stoichiometric anchors (section 2.1; bulk measurements of cultures give 4–6 pg); tRNA counts are culture means times 0.7, an assumption; mRNA counts are inferred from the polysome share (section 6.5). Proteins are scaled to the G1 cell by per-protein size slopes measured in synthetic medium (section 2.1). 73 proteins of other genotypes, mating type or conditions are set to zero by a curated list, which is incomplete. tRNA species are split by gene copies, and their structures are predictions without modified nucleosides. Relative abundances do not match counted structures exactly: histone H3 and H2A are 0.71 and 0.86 of what the nucleosomes need (the nucleosome count is fixed, so the missing copies are simply not booked), H2B is 1.5 times (the surplus is packed as free H2B), and nucleoporins beyond the pores' need are packed free. |
| Ribosomal proteins | Ribosomal proteins are 16% of the model's protein mass, against 29–32% in three proteomics datasets of fast-growing yeast (Metzl-Raz *et al.* 2017, Björkeroth *et al.* 2020, Xia *et al.* 2022; none is BY4741 in YPD), 15–19% in the mass-spectrometry studies collected by Ho *et al.* 2018 and 2–7% in its GFP and TAP studies. At 3.5 pg of protein, 30% would be about 460,000 ribosomes, which no count supports. The model has 210,960 mature ribosomes (18.4 µM in the cytosol), against about 23 µM by cryo-ET (Delarue *et al.* 2018; Goetz *et al.* 2025, preprint) and about 220,000 in a G1 cell by serial-section EM (Yamaguchi *et al.* 2011, abstract only). Ribosomal proteins not in ribosomes are packed free: 2.7% of the protein mass (73 RPL/RPS genes, 0.094 pg; 2.3% for the 80S-subunit genes alone). |
| Geometry | A composite of segmented cells, scaled to 34 µm³. The vacuole is one real segmented vacuole (section 3.3), from a cell larger than a G1 cell, scaled to 17.2% of the cell; whether G1 vacuoles are one body or several lobes is not settled by the data (section 3.3). Organelle volume fractions are from different studies and strains (section 3.1). The cell volume follows from the protein total and an assumed cytosolic density; dry-mass measurements favour a somewhat larger cell and the cryo-ET ribosome concentration a smaller one (section 10.3). Procedural mitochondria built to measured dimensions of glucose-grown cells but not to any segmented cell; nucleoid positions relative to cristae are by analogy with mammalian cells. No bud, so no cell-cycle-dependent structures. |
| Mitochondria and small compartments | Mitochondria are 3% of the cell, against 4.77% measured in glucose (Di Bartolomeo *et al.* 2020, another strain). By mass, the matrix holds 96.6% of its request (206 mg/mL macromolecular), the intermembrane space 99.1% and the inner membrane, 13.6 µm² with short cristae, 98.3% (section 6.7). The peroxisomal membrane holds 81.8% of its proteins. The nucleolus is not thinned and holds 73.7% of its requested mass. The Golgi face holds 76.5% of its request (section 4.4). Mitochondrially encoded subunits are inferred from their complexes. |
| Build content | Stated as found in this build: the eisosome lattice holds about 7% of Pil1 and Lsp1 (1,977 Pil1 and 1,694 Lsp1 dimers); the rest is packed as Pil1 14-mers and Lsp1 dimers on the plasma membrane outside the furrows. All Spc110 is in Spc110–calmodulin heterodimers packed with the proteome, so no free Spc110 is placed at the spindle pole body; there is therefore no calmodulin at the SPB and the 2 : 1 : 1 core scaling does not run (Spc42 379, Spc29 357, Cnm67 390, each filled from its pool; section 6.2). ATP synthase: 2,068 dimers are placed on the crista rims as pairs of monomer units (4,136 of the 14,555 placed complexes, 28%); the rest sit free in the inner membrane. TOM1 (749 copies) has no AlphaFold model and is not placed. Some species are strongly under-placed in crowded compartments (nucleolar NCL1 2.6%, NOP8 1.7%, ESF1 1%; MIC60 13%). |
| Chromatin | About one nucleosome in ten (6,341) is flagged for the linker histone Hho1 and keeps the closed entry–exit geometry; the other nucleosomes are open, with 10 bp unwrapped at each end (one two-state rule shared with the human cell; 6,266 Hho1 placed). Against Hi-C, the balanced cis share (0.59) and centromere clustering (11.0×) are above both maps (0.39–0.51 and 4.0–7.2×); the contact decay (P(s) slope −1.15) and telomere clustering (1.7×) are inside their range. |
| Packing artefacts | Containment: 1,145 per million sampled packed instances (300 sampled tiles) have their centre outside their compartment, all in membrane-face shells (section 8.3); none in volumes or membranes. No clashes between packed molecules in the pipeline's sphere-tree check. Pre-placed structures are built, not packed, and touch each other by construction (polysome chains, nucleosomes and their linker DNA). |
| Disorder | Disordered segments of proteins with more than 50 disordered residues are coarse blobs of 1.5 times their volume (section 5.1), not chains; only the FG domains of 4 Nups are threaded chains. |
| Condensates | None are modelled. |
| Localization | Agrees with independent N-terminal SWAT calls for 66–75% of proteins and with spatial proteomics for 85% (section 9.1); the references agree with each other for about 74%. Rabs and other prenylated proteins follow their annotation, which for some (Ypt52, Ykt6) is a curator default. Bulk steady state. Measured shares (CYCLoPs) only between compartment groups and only where imaging and annotation agree; within groups, and for proteins without imaging data, dual localizations are weighted by rank. 605 proteins default to the cytosol. |
| Nucleolus | Active rRNA genes are self-avoiding walks, not the real tandem array; nascent transcripts are free threads rather than compact RNPs and fit only partly. The number of active genes is per genome, so the small nucleolus (0.47 µm³) is crowded. One structure per pre-ribosome stage. No 5S rDNA (Pol III) or snoRNA genes. tRNA genes are not gathered at the nucleolus (no rule; section 6.3). |
| Cytoskeleton | No septins, fimbrin or formins. The spindle-pole-body core does not follow the measured core stoichiometry and has no measured copy number (row "Build content"; section 6.2). Actin partition and filament lengths are assumptions. |
| Plasma membrane | Eisosome coats hold only about 7% of Pil1/Lsp1 (row "Build content"); only Sur7 and Nce102 are concentrated in the furrows. The endocytic coat is partial (no clathrin) and randomly oriented, and invagination depths are assumed uniform. |
| Endocytic sites | Ribosomes (and cytoplasmic pre-ribosomes) are kept out of a zone around each site, as measured: a capsule 181 nm across along the invagination axis reaching 100 nm beyond the tip (Picco *et al.* 2018, Buser & Drubin 2013; `wc3d.exclusion_zones`); other molecules fill it, and the displaced ribosomes are packed elsewhere. Invaginations are shallow: depths are drawn up to 100 nm, and the deepest in this build is 99.7 nm, against about 100 nm on average and up to 140 nm at scission by tomography (Kukulski *et al.* 2012). The tubes are 24 nm wide (measured tip radius 11.6 ± 2.6 nm; section 3.2). About half of the Rvs dimers asked for fit on them (section 6.4). Actin per site is half the measured peak (section 6.4). |
| Nuclear pore basket | Not built. The only deposited basket model (8ZZC, integrative) resolves about a quarter of each Mlp1/Mlp2 as coarse beads, and their AlphaFold models are compact rather than the long coiled coils of the basket filaments. Mlp1, Mlp2 and Pml39 are packed free next to the nuclear envelope. |
| Contact sites | Only the nucleus–vacuole junction. The ER here is cortical and perinuclear, so ER–mitochondria (ERMES) and other cytoplasmic-ER contacts have no place. |
| Lipids and wall | Lipid compositions from isolated organelle membranes (1991), partly from non-glucose cultures; this viewer draws both leaflets of every membrane with the same composition. The cell-wall polysaccharides, chitin and polyphosphate are not drawn in this viewer (section 7). One bud scar in the cell surface (rim height assumed), no birth scar. |
| mRNA | The mRNA between ribosomes is drawn shorter than its nucleotides, and the tails carry the rest (section 6.5). Ribosomes carry Stm1 (the idle-ribosome structure 4V88) and no tRNAs or elongation factors. The number of mRNAs is inferred from the measured polysome share, load and occupancy (section 6.5): 55,500 per average cell, near one direct count (about 60,000) and 1.5 times the other (36,139); 79% of cytosolic ribosomes are on mRNAs (82–85% measured). Per-gene localization tests are noisy, since a typical gene has few mRNA copies. |
| Missing classes | Metabolites, ions, water, glycogen, trehalose, polyphosphate (drawn procedurally only in Magnusson's viewer). The measured metabolites would add 1.1 pg (3.8 × 10⁹ molecules) to the 3.5 pg of protein; they are counted (section 9.1, Metabolism), not placed. |

## 12. Data sources and references

### 12.1 Data

| Source | Use | Terms |
|---|---|---|
| RCSB Protein Data Bank | Experimental structures | CC0 |
| AlphaFold Protein Structure Database | Monomers and predicted homo- and heterodimers (Jumper *et al.* 2021, Nature 596:583; Varadi *et al.* 2024, Nucleic Acids Res. 52:D368) | CC-BY 4.0 |
| PaxDb | Integrated whole-organism protein abundances for *S. cerevisiae* | |
| UniProt | Proteome UP000002311: sequences, subcellular location, transmembrane segments, topology, subunit structure | |
| Gene Ontology | Cellular-component annotations | |
| Complex Portal (EMBL-EBI) | Curated complexes for taxon 559292 | |
| IntAct | Physical interactions, to decide heterodimer binding | |
| Alliance of Genome Resources | Paralog pairs | |
| AlphaFold 3 pool predictions (in-house, unpublished) | Pair scores for partner placement (organisation layer, off in this build) | not public |
| STRING v12 | Evidence for AlphaFold heterodimers (combined score ≥ 700; this build); network profiles of the organisation layer (off in this build) | CC-BY 4.0 |
| SEC-MS of yeast lysates: Beltrao lab 2026 (YPD and NaCl; unpublished, processed tables deposited with the pipeline inputs), Pang *et al.* 2020 (Mol. Cell. Proteomics; PRIDE PXD019513), Swamy *et al.* 2022 (Nat. Commun.; PRIDE PXD028358) | Shares of homo-oligomers and AlphaFold homodimers, co-elution evidence for heterodimers (section 5.2; this build only) | lab data CC BY-NC 4.0; PRIDE CC0 |
| CYCLoPs (Koh *et al.* 2015) | LOC-scores of the three wild-type GFP-collection screens (thecellvision.org/cyclops), for compartment shares | |
| Vögtle *et al.* 2017 | Submitochondrial localization of 810 proteins (Supplementary Data 5) | CC-BY 4.0 |
| Morgenstern *et al.* 2017 | High-confidence mitochondrial proteome, enrichment classes, submitochondrial classes (Table S1) | |
| Zinser *et al.* 1991 | Phospholipid classes and ergosterol of isolated organelle membranes (Tables 4, 5) | |
| EMPIAR-11416 (cryo-plasma FIB/SEM of yeast), segmented into cell, vacuole, lipid-droplet and nucleus meshes | The cell outline and lipid droplets (cell 08), the position of the vacuole (cell 08's vacuoles) and the nucleus (cell 05) of the model cell (section 3.3) | CC0 |
| Chen *et al.* 2025, Supplementary file S8 (soft X-ray tomography of unbudded G1 BY4741 in YPD) | Number, sphericity and ellipsoid axis ratios of the vacuole (section 3.3) | |
| EMPIAR-12534 (in-cell cryo-ET of BY4741 in YPD; Chang *et al.* 2025), 50 segmented membrane meshes | Outer-membrane diameter, membrane spacing, crista area, density and depth, measured here on the YPD meshes (`pipeline/data/validation/literature/mitochondria/`; section 3.3) | |

### 12.2 Literature behind the parameters

| Reference | Used for |
|---|---|
| Carroll KM *et al.* (2011). *Mol. Cell. Proteomics* 10:M111.007633; Sherman F (2002). *Methods Enzymol.* 350:3–41 | Protein mass per cell (4–5 pg; 6 pg) |
| Ho B, Baryshnikova A, Brown GW (2018). *Cell Systems* 6:192–205 | Unified protein abundances (copy-number comparison) |
| Jorgensen P *et al.* (2002). *Science* 297:395–400 | Cell volume |
| Uchida M *et al.* (2011). *Yeast* 28:227–236 | Organelle volume fractions (soft X-ray tomography) |
| Dumoux M *et al.* (2023). *eLife* 12:e83623; EMPIAR-11416 | Cryo-plasma FIB/SEM volume of yeast; segmented cells used for nucleus, vacuole and lipid-droplet characteristics |
| Jorgensen P *et al.* (2007). *Mol. Biol. Cell* 18:3523–3532 | Nuclear-to-cell volume ratio |
| Yamaguchi M *et al.* (2011). *Microscopy* 60:321–335, doi:10.1093/jmicro/dfr052 | Serial-section EM comparison |
| Delarue M *et al.* (2018). *Cell* 174:338–349.e20, PMID 29937223 | Ribosome concentration by cryo-ET (about 14,000 per µm³ of cytoplasm) |
| Lanz MC *et al.* (2024). *Nat Struct Mol Biol* 31:1859–1871, PMID 39048803 | Per-protein size scaling, used to scale to the G1 cell |
| Miura F *et al.* (2008). *BMC Genomics* 9:574, PMID 19040753 | mRNAs per cell in YPD (36,139), a test of the inferred mRNA total |
| Chen Y *et al.* (2020). *Mol Cell* 78:359–370.e6, PMID 32246903 | mRNAs scale with cell size in G1 |
| Villers J *et al.* (2017). *Mol Cell Proteomics* 16:1652–1668, PMID 28679684; Delom F *et al.* (2006). *Proteomics* 6:3029–3039, PMID 16622836; Navarre C *et al.* (2002). *Proteomics* 2:1706–1714, PMID 12469340 | Plasma-membrane proteomes (validation, section 9.1) |
| Wiederhold E *et al.* (2009). *Mol Cell Proteomics* 8:380–392, PMID 19001347; Zahedi RP *et al.* (2006). *Mol Biol Cell* 17:1436–1450, PMID 16407407; Inadome H *et al.* (2005). *Mol Cell Biol* 25:7696–7710, PMID 16107716; Wang X *et al.* (2017). *eLife* 6:e23816, PMID 28287394 | Vacuolar-membrane, mitochondrial outer-membrane, Golgi and tubular-ER proteomes (validation) |
| Schäfer H *et al.* (2001). *Electrophoresis* 22:2955–2968, PMID 11565790; Yi EC *et al.* (2002). *Electrophoresis* 23:3205–3216, PMID 12298092; Marelli M *et al.* (2004). *J Cell Biol* 167:1099–1112, PMID 15596542; Athenstaedt K *et al.* (1999). *J Bacteriol* 181:6441–6448, PMID 10515935; Currie E *et al.* (2014). *J Lipid Res* 55:1465–1477, PMID 24868093 | Peroxisome and lipid-droplet proteomes (validation) |
| Park JO *et al.* (2016). *Nat Chem Biol* 12:482–489, doi:10.1038/nchembio.2077 | Absolute metabolite concentrations and net fluxes (validation, Metabolism) |
| Chen Y, Nielsen J (2021). *PNAS* 118:e2108391118, doi:10.1073/pnas.2108391118 | In vivo enzyme turnover (k_app, k_max) |
| Masaryk J, Sychrová H (2022). *J Fungi* 8:432, PMID 35628688 | Cellular K⁺ |
| Schaber J *et al.* (2010). *Eur Biophys J* 39:1547–1556, PMID 20563574; Goldenbogen B *et al.* (2016). *Open Biol* 6:160136, PMID 27605377 | Turgor pressure (volume response; AFM) |
| Swaffer MP *et al.* (2021). *Mol Cell* 81:4861–4875.e7, PMID 34731644 | Total mRNA rises with cell size |
| Zenklusen D, Larson DR, Singer RH (2008). *Nat Struct Mol Biol* 15:1263–1271, PMID 19011635 | About 60,000 mRNAs per cell (a rescaled count) |
| Riba A *et al.* (2019). *PNAS* 116:15023–15032, PMID 31292258 | Ribosomes per mRNA per gene (test) |
| Youn JY *et al.* (2010). *Mol Biol Cell* 21:3054–3069, PMID 20610658 | Rvs161/167 form 18–20 nm tubules in vitro (endocytic tube width) |
| Zinser E *et al.* (1991). *J Bacteriol* 173:2026–2034, PMID 2002005 | Phospholipid per protein of isolated vacuoles (vacuolar membrane area, section 3.3) |
| Schneiter R *et al.* (1999). *J Cell Biol* 146:741–754, PMID 10459010 | Protein per phospholipid of isolated vacuoles (section 3.3) |
| Gomes de Mesquita DS, ten Hoopen R, Woldringh CL (1991). *J Gen Microbiol* 137:2447–2454, PMID 1770360 | Vacuole fragmentation at bud emergence (section 3.3) |
| Goetz SK *et al.* (2025). bioRxiv preprint, doi:10.64898/2025.12.22.696049 (Europe PMC PPR1230379; not peer reviewed) | Ribosome concentration by cryo-ET (14,517 ± 3,193 per µm³ of cytosol) |
| Orlean P (2012). *Genetics* 192:775–818 | Cell-wall thickness and composition |
| Wolf W *et al.* (2012). *PLoS ONE* 7:e39703 | Cortical ER coverage |
| Winey M *et al.* (1997). *Mol. Biol. Cell* 8:2119–2132 | NPC number |
| Ejsing CS *et al.* (2009). *PNAS* 106:2136–2141 | Lipid composition |
| Huh WK *et al.* (2003). *Nature* 425:686–691 | GFP localization |
| Kefauver JM *et al.* (2024). *Nature* 632:664–671 | Pil1/Lsp1 eisosome lattice on native membranes (8QB7, 8QB8) |
| Lynch-Day MA, Klionsky DJ (2010). *FEBS Lett.* 584:1359–1366; Yuga M *et al.* (2011). *J. Biol. Chem.* 286:13704–13713 | Cvt pathway; Cvt cargo (Ape1, Ams1, Ape4) reaches the vacuole lumen without a signal peptide |
| Laporte D *et al.* (2008). *J. Cell Biol.* 181:737–745 | 26S proteasome nuclear in growing cells |
| Bystricky K *et al.* (2004). *PNAS* 101:16495–16500 | Chromatin compaction and persistence in living yeast (fibre) |
| Arbona JM *et al.* (2017). *Genome Biol.* 18:81 | Chromatin compaction and persistence from imaging and Hi-C (fibre radius choice) |
| Pelechano V, Chávez S, Pérez-Ortín JE (2010). *PLoS One* 5:e15442 | mRNA molecules per gene (Table S1); engaged Pol II |
| Arava Y *et al.* (2003). *PNAS* 100:3889–3894 | Mean ribosome occupancy (71%) and density (one ribosome per 156 nt) as inputs; per-gene values and the polysome share (85 ± 5%) as tests (sections 6.5, 11) |
| Chereji RV, Ramachandran S, Bryson TD, Henikoff S (2018). *Genome Biol.* 19:19 | H3 chemical-cleavage dyad maps: measured nucleosome positions of the fibre |
| Rossi MJ *et al.* (2021). *Nature* 592:309–314 | Promoter nucleosome-depleted regions (NDR filter); ChIP-exo sites of chromatin proteins |
| Oberbeckmann E *et al.* (2019). *Genome Res.* 29:1996–2009 | Absolute nucleosome occupancy and count (held-out test) |
| Weiner A *et al.* (2015). *Mol. Cell* 58:371–386 | MNase nucleosome positions, unstressed (held-out test) |
| Schep AN *et al.* (2015). *Genome Res.* 25:1757–1770 | ATAC-accessible regions (held-out test) |
| Brogaard K, Xi L, Wang JP, Widom J (2012). *Nature* 486:496–501 | Chemical nucleosome map (count cross-check; sacCer2, not used) |
| Eaton ML *et al.* (2010). *Genes Dev.* 24:748–753 | Nucleosome-free regions at origins (check of the dyad calls) |
| Siow CC *et al.* (2012). *Nucleic Acids Res.* 40:D682–D686 | OriDB confirmed replication origins (MCM double hexamers, ORC) |
| Joglekar AP *et al.* (2006). *Nat. Cell Biol.* 8:581–585 | Kinetochore protein copy numbers |
| Marcand S, Gilson E, Shore D (1997). *Science* 275:986–990 | Rap1 sites every 18 bp on ~300 bp telomeric tracts (17 Rap1 per end) |
| Swygert SG *et al.* (2014). *Nat. Commun.* 5:4751; Swygert SG *et al.* (2018). *PNAS* 115:12447–12452 | Two Sir3 and one to two Sir2–Sir4 per nucleosome on reconstituted arrays (upper bounds in cells) |
| Muller EG *et al.* (2005). *Mol. Biol. Cell* 16:3341–3352 | SPB core stoichiometry Spc42:Spc29:Spc110:Cmd1:Cnm67 = 2:1:1:1:1 (as used by Viswanath *et al.* 2017) |
| Haeusler RA *et al.* (2008). *Genes Dev.* 22:2204–2214 | tRNA-gene clusters at the nucleolus in wild type (test) |
| Ikeuchi K *et al.* (2019). *EMBO J.* 38:e100276 (PDB 6I7O); Tesina P *et al.* (2020). *EMBO J.* 39:e103365 (PDB 6T83) | Collided-disome pose (6I7O used; 6T83 within 15° and 2.9 nm) |
| Meydan S, Guydosh NR (2020). *Mol. Cell* 79:588–602 | Disome footprints of 57–63 nt: at most about 5 nt between collided ribosomes |
| Zhao T *et al.* (2021). *Genome Biol.* 22:16 | 5.8% of ribosomes in collided disomes in exponential yeast (test) |
| Chan PP, Lowe TM (2016). *Nucleic Acids Res.* 44:D184–D189 | GtRNAdb mature tRNA sequences (42 isoacceptors) |
| Percudani R, Pavesi A, Ottonello S (1997). *J. Mol. Biol.* 268:322–330 | tRNA levels follow tRNA gene copy number in growing yeast |
| Passaro S *et al.* (2025). bioRxiv 10.1101/2025.06.14.659707 | Boltz-2, used to predict the tRNA structures |
| Kim SJ *et al.* (2018). *Nature* 555:475–482 | Copies of each nucleoporin per pore (Supplementary Table 2A), for the nucleoporin bookkeeping and the pore anchor |
| von der Haar T (2008). *BMC Syst. Biol.* 2:87 | 187,000 ± 56,000 ribosomes per cell (check of the protein scale) |
| Brothers M, Rine J (2022). *eLife* 11:e75653 | Sir3 ChIP-seq of cycling cells: which nucleosomes are Sir-bound |
| Goodnight D, Rine J (2020). *eLife* 9:e58910 | Sir4 ChIP-seq with untagged control (held-out test of the Sir-bound nucleosomes) |
| Teytelman L, Thurtle DM, Rine J, van Oudenaarden A (2013). *PNAS* 110:18602–18607 | Highly expressed genes give false ChIP signal (why Sir-bound nucleosomes are limited to chromosome ends) |
| Zhong J *et al.* (2016). *Genome Res.* 26:351–364 | Per-base DNase I cuts in log-phase yeast (held-out test of nucleosome positions) |
| Zelin E *et al.* (2012). *Mol. Cell* 48:459–470 | DNase-hypersensitive sites of wild-type BY4741 (held-out test) |
| Dubreuil B *et al.* (2019). *Nucleic Acids Res.* 47:D1245–D1249; Meurer M *et al.* (2018). *Nat. Methods* 15:598–600 | YeastRGB images of the C-SWAT mNeonGreen library with a nuclear-envelope marker (nucleus/cytoplasm test on raw images) |
| Das H *et al.* (2026). *Histochem. Cell Biol.* 164:8 | Absolute proteome of glucose-grown yeast (copy-number check) |
| Gade VR *et al.* (2025). *Cell Rep.* 44:116204 (preprint 10.1101/2024.11.14.623620); Kunzi M *et al.* (2026), bioRxiv 10.64898/2026.08.29.747980 | 40 nm GEM diffusion in budding yeast (test); cytoplasmic dry mass and protein concentration (check) |
| Ohsawa S *et al.* (2026). bioRxiv 10.64898/2026.09.03.749057 | Nucleus 5.3–6.3% of the cell in control strains (check) |
| Pelechano V, Wei W, Steinmetz LM (2013). *Nature* 497:127–131 | Per-gene UTR lengths (TIF-seq, YPD) |
| Subtelny AO *et al.* (2014). *Nature* 508:66–71 | Per-gene poly(A) tail lengths (PAL-seq) and translational efficiency |
| Williams CC, Jan CH, Weissman JS (2014). *Science* 346:748–751 | mRNAs translated at the mitochondrial surface (−CHX calls) |
| Jan CH, Williams CC, Weissman JS (2014). *Science* 346:1257521 | ER-enriched secretome genes (Sec63 proximity ribosome profiling) |
| Chartron JW, Hunt KCL, Frydman J (2016). *Nature* 536:224–228 | Membrane-polysome enrichment per gene (held-out test of ER mRNAs) |
| Bullitt E, Rout MP, Kilmartin JV, Akey CW (1997). *Cell* 89:1077–1086; Viswanath S *et al.* (2017). *Mol. Biol. Cell* 28:3298–3314 | Spindle pole body layers (cryo-EM; integrative model of the core) |
| Thompson M, Haeusler RA, Good PD, Engelke DR (2003). *Science* 302:1399–1401 | tRNA genes cluster at the nucleolus (check; Hi-C does not show it) |
| Saint-Georges Y *et al.* (2008). *PLoS One* 3:e2293 | Mitochondrion-localized mRNAs (held-out test) |
| Chen J *et al.* (2025). *Mol. Biol. Cell* 36:ar132; Di Bartolomeo F *et al.* (2020). *PNAS* 117:7524–7535 | Organelle volumes by soft X-ray tomography (vacuole fraction and the single near-spherical vacuole, Supplementary file S8); mitochondrial volume in glucose (checks) |
| Barbosa AD *et al.* (2015). *Mol. Biol. Cell* 26:3641–3657; Santana-Sosa S, Matos-Perdomo E, Ayra-Plasencia J, Machín F (2023). *Int. J. Mol. Sci.* 24:9829; Yang CH, Lambie EJ, Hardin J, Craft J, Snyder M (1989). *Chromosoma* 98:123–128 | Nucleolus at the envelope next to the vacuole; nucleolus opposite the spindle pole body |
| Severs NJ, Jordan EG, Williamson DH (1976). *J. Ultrastruct. Res.* 54:374–387; Kohler V, Büttner S (2021). *Contact* 4:25152564211016608; Otto FB, Thumm M (2020). *Int. J. Mol. Sci.* 21:4506 | No nuclear pores in the nucleus–vacuole junction (Severs 1976 and Pan 2000, as cited by the two reviews) |
| Egner A, Jakobs S, Hell SW (2002). *PNAS* 99:3370–3375 | Mitochondrial tubule diameter in glucose (live 4Pi microscopy) |
| Chang YT *et al.* (2025). *J. Cell Biol.* 224:e202407110 (EMPIAR-12534) | Mitochondrial membrane spacing and cristae in BY4741 in YPD (cryo-ET; meshes measured here) |
| Stoldt S *et al.* (2019). *PNAS* 116:9853–9858; Klecker T, Westermann B (2021). *Open Biol.* 11:210238 | Crista shape and placement (short, sheet-like, on two opposing sides); few cristae in glucose; ATP synthase per mitochondrial mass in glucose |
| Osman C *et al.* (2015). *PNAS* 112:E947–E956; Göke A *et al.* (2020). *Mol. Biol. Cell* 31:527–545; Seel A *et al.* (2023). *Nat. Struct. Mol. Biol.* 30:1549–1560; Kukat C *et al.* (2015). *PNAS* 112:11288–11293 | Nucleoids per µm of tubule and their spacing; mtDNA copies per cell and per fL; separate networks per cell; nucleoids in crista-free matrix (mammalian) |
| Metzl-Raz E *et al.* (2017). *eLife* 6:e28034; Björkeroth J *et al.* (2020). *PNAS* 117:21804–21812; Xia J *et al.* (2022). *Nat. Commun.* 13:2819 | Ribosomal-protein share of the proteome in fast-growing yeast (limitation, section 11) |
| Picco A *et al.* (2018). *Mol. Biol. Cell* 29:1346–1358; Buser C, Drubin DG (2013). *Microsc. Microanal.* 19:381–392 | Endocytic tip radius and ribosome exclusion zone (limitation, section 11) |
| Strádalová V *et al.* (2009). *J. Cell Sci.* 122:2887–2894; Karotki L *et al.* (2011). *J. Cell Biol.* 195:889–902 | Eisosome furrow dimensions and number |
| Bharat TAM, Hoffmann PC, Kukulski W (2018). *Structure* 26:879–886 | In-situ eisosome coat diameter |
| Kukulski W *et al.* (2012). *Cell* 150:508–520; Kukulski W *et al.* (2016). *eLife* 5:e16036 | Endocytic invagination depth at scission, vesicle size, tip radius |
| Pillet F *et al.* (2014). *BMC Biol.* 12:6 | Bud-scar diameter and profile (AFM) |
| Gotta M *et al.* (1996). *J. Cell Biol.* 134:1349; Duan Z *et al.* (2010). *Nature* 465:363; Therizols P *et al.* (2010). *PNAS* 107:2025 | Telomere foci; Rabl layout and arm-length dependence |
| Pelechano V, Chávez S, Pérez-Ortín JE (2010). *PLoS One* 5:e15442 | Engaged Pol II per gene |
| West M *et al.* (2011). *J. Cell Biol.* 193:333 | Ribosome density on the cortical ER |
| Picco A *et al.* (2015). *eLife* 4:e04535 | Molecules per endocytic site; Rvs161/167 assembly on the invagination |
| Pan X *et al.* (2000). *Mol. Biol. Cell* 11:2445; Jeong H *et al.* (2017). *PNAS* 114:E4539 | Nucleus–vacuole junction (no pores there, section 6.1); Vac8–Nvj1 structure (5XJG) |
| Kisonaite M *et al.* (2023). *Nat. Struct. Mol. Biol.* 30:670 | RAC on the 80S ribosome (7Z3N) |
| Baba M *et al.* (1997). *J. Cell Biol.* 139:1687 | Cvt vesicle size |
| Bru S *et al.* (2025). *eLife* 14:RP108181; Christ JJ *et al.* (2020). *Biotechnol. Bioeng.* 117:2089 | Vacuolar polyphosphate store; polyP chain length |
| Klis FM *et al.* (2002). *FEMS Microbiol. Rev.* 26:239–256 | Cell-wall composition (chitin 1–2%) |
| Sickmann A *et al.* (2003), *PNAS*; Reinders J *et al.* (2006), *J. Proteome Res.* | Excluded high-throughput organelle calls |
| Dolgalev G *et al.* (2023). *Int. J. Mol. Sci.*, doi:10.3390/ijms24032081 | Protein density comparison |
| Kostinski S, Reuveni S (2021). *Phys. Rev. Research*, doi:10.1103/physrevresearch.3.013020 | Ribosome count comparison |
| Warner JR (1999). *Trends Biochem. Sci.* 24:437–440 | Ribosome production rate; about 200,000 ribosomes per cell |
| French SL, Osheim YN, Cioci F, Nomura M, Beyer AL (2003). *Mol. Cell. Biol.* 23:1558–1568 | Active rRNA genes, Pol I per gene, elongation rate (Miller spreads) |
| Dammann R *et al.* (1995). *Mol. Cell. Biol.* 15:5294–5303; Merz K *et al.* (2008). *Genes Dev.* 22:1190–1204 | Active rDNA is nucleosome-depleted (psoralen accessibility; Hmo1 chromatin) |
| Kos M, Tollervey D (2010). *Mol. Cell* 37:809–820 | Co-transcriptional pre-rRNA cleavage |
| Barandun J *et al.* (2017), Cruz VE *et al.* (2022), Kater L *et al.* (2020), Malyutin AG *et al.* (2017), Scaiola A *et al.* (2018); Neyer S *et al.* (2016), *Nature* 540:607 | Pre-ribosome structures; Pol I elongation complex (5M3F) |
| Maritan M *et al.* (2022). *J. Mol. Biol.* 434:167351 | Whole-cell modelling approach |
| Weill U *et al.* (2018). *Nat. Methods* 15:617–622 | N-terminal SWAT GFP localization (independent validation, 9.1) |
| Nightingale DJH, Oliver SG, Lilley KS (2019). *Curr. Opin. Chem. Biol.* 48:86–95 | hyperLOPIT spatial proteome of yeast (validation, 9.1) |
| Gallego O *et al.* (2010). *Mol. Syst. Biol.* 6:430 | Protein–lipid arrays (membrane-anchor test, 9.1) |
| Beckmann BM *et al.* (2015). *Nat. Commun.* 6:10127; Matia-González AM *et al.* (2015). *Nat. Struct. Mol. Biol.* 22:1027–1033; Mitchell SF *et al.* (2013). *Nat. Struct. Mol. Biol.* 20:127–133 | RNA-interactome capture (diffusion test, 9.1) |

### 12.3 PDB entries used for assemblies and templates

| Assembly or template | PDB entries |
|---|---|
| Ribosome and polysomes | 4V88, 7ZW0 |
| Pre-ribosomes and rDNA transcription | 5WLC, 7R7A, 6YLH, 5T62, 6FAI; Pol I elongation complex 5M3F |
| ER translocons | 2WW9, 7AFT |
| Nuclear pore and nucleosome | 7N9F, 1ID3 |
| Microtubules | 8QV3, 5W3F |
| Actin and actin-binding proteins | 9GO5, 5JLF, 8UXW, 8F8Q |
| Mitochondrial inner membrane | 8F39, 4B2Q; complexes III and IV 8YIO, 9ETZ; mitoribosome subunits 8UXA, 9HM0 |
| Eisosomes | 8QB7, 8QB8 |
| RAC on the ribosome; Pol II elongation complex; Cvt cargo; nucleus–vacuole junction | 7Z3N; 1Y1W; 5JGF (Ape1 dodecamer); 5XJG |
| Other curated complexes | 6FVT, 2UV8, 4V94, 4C3I, 1WCM, 5FJ8, 7VH5, 7TMR |

The other complexes and homo-oligomers are listed per species in the viewer's inspect panel: click any molecule.

## 13. Reproducibility and data access

- **Pipeline.** This build was made with the shared whole-cell pipeline `wholecell` ([github.com/pedrobeltrao/wholecell](https://github.com/pedrobeltrao/wholecell); tag `paper-yeast-v10chr`, commit f606df6), which runs G. Magnusson's yeast engine, vendored under `plugins/yeast/engine/`, for the yeast protein table, and its own stages for the rest, in order: geometry, inventory (with the shared assembly rules), library (the shared structure builder), pre-placed structures (the yeast builders of section 6, run by the pipeline), packing, validation (the pipeline's suite; the engine's validation scripts were run on the build's files afterwards, section 9.1) and export. The cell configuration is `config/cells/yeast_next.yaml`; the pins of the paper builds are in `config/paper_builds.yaml`, and `docs/REBUILD.md` describes a rebuild step by step. This build took about 3 hours on one node; the chromatin relaxation needs one NVIDIA GPU.
- **Geometry.** The cell geometry is a fixed geometry package made from Magnusson's geometry of run X5 at seed 0 (`analytic_x5_s0`: distance fields, primitives and pores, with its own manifest and validation), so the cell is the same in every rebuild.
- **Inputs.** Every input is listed with size, checksum, source and licence in `docs/data_inputs.md` (machine-readable: `data_manifest.tsv`) and checked against its checksum when a build starts (`frozen_inputs.tsv` in the build folder). Redistributable inputs are deposited on Hugging Face (`pedrobeltrao/wholecell-inputs`, fetched with `scripts/fetch_inputs.py`); the others are fetched from their sources. The AlphaFold 3 pool predictions (section 8.4) are not public; this build does not use them for placement.
- **Seeds and determinism.** Every builder has its own random stream derived from the master seed (0 here), and builds run with `PYTHONHASHSEED=0`. Builds of the same commit, configuration and inputs are identical in model, library, packing and validation (`scripts/ci_compare_builds.py` compares two builds by content), except the GPU Brownian-dynamics diffusion runs (section 9.1); whether the GPU chromatin relaxation of this build repeats bit for bit has not been checked here.
- **Release record.** The build folder holds `BUILD_STAMP.json` (commit, configuration hash, seed, host, start time) and `FREEZE.json` (release tag paper-yeast-v10chr, accepted by decision on 2026-12-10, with the checksum of the export manifest `export/MANIFEST.sha256`).
- **Viewer.** This viewer is `wholecell-viewer` ([github.com/pedrobeltrao/wholecell-viewer](https://github.com/pedrobeltrao/wholecell-viewer); live at [pedrobeltrao.github.io/wholecell-viewer](https://pedrobeltrao.github.io/wholecell-viewer/)), one WebGPU viewer for several cells that reads everything cell-specific (regions, colours, geometry, molecule classes, bookmarks, this document) from the exported data. It is not Magnusson's viewer and has none of its simulation or export functions (section 14).
- **Data.** The exported data of this build (tiles, residue-bead library, geometry fields, meshes, bookmarks, this document, licence and attribution) are at [huggingface.co/datasets/pedrobeltrao/wholecell-viewer-data](https://huggingface.co/datasets/pedrobeltrao/wholecell-viewer-data), folder `yeast/20261206-f606df6-s0-v10chr/` (CC BY-NC 4.0). The tiles store every instance as a species index, a position quantised to about 0.0055 nm and an orientation; the residue-bead library is in `library/`.
- **Full-atom coordinates.** The viewer fetches full-atom models live from RCSB and AlphaFold DB for display in Mol*.
- **The engine's own documentation.** `plugins/yeast/engine/` holds Magnusson's description of his pipeline (`README_source.md`, `MODEL.md`) and the changes made to port it (`PORT_PATCHES.md`).

## 14. Simulating a box of the cell

Magnusson's own viewer can cut a cube of 30–200 nm out of the packed cell, run rigid-body Brownian dynamics of its molecules on the GPU in the browser, and export the box as files for molecular dynamics (OpenMM, Martini). This viewer has neither function. Brownian dynamics of boxes cut from this build ran offline for the diffusion test of section 9.1; the method is described in section 14 of the engine's `MODEL.md`.
