# Jurkat T cell model

A molecular model of one whole human Jurkat T cell (cell 1 of the OpenOrganelle FIB-SEM dataset jrc_jurkat-1). The
cell's shape and organelles come from the electron-microscopy (EM) segmentations. Every protein copy we expect in the
cell, plus chromatin, ribosomes, mRNA and the cytoskeleton, is placed in it as a 3D structure with one bead per amino-acid
residue or nucleotide (disordered segments as coarse blobs).

The model is a **static snapshot** built by data-driven placement (packing). It is not a simulation: molecules do not
move or interact, and their exact positions within a compartment are random except where data constrain them.

Status: preview. The model and the viewer were built largely by AI coding agents (Claude Code) under human direction.
They have not been peer reviewed and are still being checked.

## At a glance

| Item | Value |
|---|---|
| Cell | Jurkat E6-1, OpenOrganelle jrc_jurkat-1 cell 1 (FIB-SEM, 4 x 4 x 3.44 nm voxels) |
| Modelled cell volume | 732 µm³ (nucleus 271 µm³, inside the nuclear-envelope midsurface) |
| Plasma membrane area | 678 µm² |
| Macromolecules in the viewer | 990.0 million: 918.7 million packed plus 71.3 million in pre-placed structures |
| Packed species | 16,027 (single proteins, complexes, homo-oligomers, AlphaFold dimers) |
| Protein | 100.0 pg per cell in the inventory (13,824 proteins with non-zero copies, 1.6 billion protein molecules); 99.5 pg placed |
| Macromolecular mass placed | 110.8 pg: the placed protein plus 11.3 pg of rRNA and nucleosomal DNA in ribosomes, nucleosomes and other RNA-protein structures |
| Packing | 98.6% of the copies and 97.9% of the mass requested from the packer placed |

## The imaged volume and its edge

The FIB-SEM volume ends at the bottom of cell 1 and cuts the cell. This flat face (the "edge of the EM data") is an
open boundary: it has no plasma membrane, no membrane proteins and no lipids, and nothing is modelled below it.

- Extrapolating the side wall of the cell below the face gives a missing cap of about 7 µm³ (1% of the cell volume)
  and 41 µm² (6% of the plasma-membrane area). Other extrapolations give 5 to 29 µm³.
- Copy numbers are scaled to the modelled part of the cell: by 0.990 for volumes and by 0.943 for the plasma membrane
  and the shells under it.
- The viewer draws the face in flat grey (a grey line on cut faces).

## Composition

**Proteins.** Copy numbers come from the Jurkat iBAQ proteome of Geiger et al. 2012 (8,818 proteins measured).

- Relative values were converted to molar fractions and scaled so that the total protein mass is 100 pg.
- 5,006 expressed but undetected proteins were imputed from RNA: a log-log fit of protein on RNA abundance over the
  detected proteins, capped at the 5th percentile of detected values (x 0.25 for low RNA calls).
- RNA expression is the median over five bulk RNA-seq datasets of Jurkat cells (HPA, Expression Atlas E-MTAB-2706 and
  three GEO series).
- Genes not expressed (6,100) and 22 genes lost in Jurkat (homozygous deletions, including the 9p21 interferon cluster)
  have no copies. Every change is recorded in a ledger.

**Assemblies.** Proteins are packed as complexes or oligomers where evidence supports it.

- Complexes from the Complex Portal use the PDB structure covering most of the complex mass (at least half); large
  machines (ribosome, nucleosome, nuclear pore, ATP synthase and others) use listed PDB entries; homo-oligomers of
  three or more chains use PDB.
- Homodimers and two-protein heterodimers use AlphaFold DB models that pass an interface-quality check.
  Heterodimers need co-elution in Jurkat size-exclusion chromatography mass spectrometry (SEC-MS, correlation at least
  0.6) or a STRING score of at least 700.
- A complex gets the median copy number of its directly measured subunits (a pair: the smaller one). Subunits more
  than 4 times below the median are left out of it; the others are raised to the median (2.7 pg raised in total,
  every change logged).
- The share of a protein in an oligomer follows its SEC-MS elution in Jurkat cells (Fossati et al. 2021 and Beltrao lab
  SEC-MS data); proteins without SEC-MS data get default shares.

**Fixed counts and nucleic acids.**

- Chromatin: 28.09 million nucleosomes on 46 chromosome chains (a diploid genome with the Jurkat copy-number changes),
  24.4 million linker histones H1, about 13,100 RNA polymerase II complexes with their nascent transcripts, 25,441 CTCF
  and about 14,400 cohesin complexes.
- Ribosomes: 2.16 million cytoplasmic 80S ribosomes in the inventory (with their rRNA); 2.13 million are placed.
- mRNA: 250,000 molecules (215,000 cytoplasmic, 35,000 nuclear; mean length about 1,920 nucleotides). The total is an
  estimate from single-cell RNA-seq counts and an assumed capture efficiency.
- Nuclear pore complexes: 2,696 (11 per µm² of nuclear envelope).
- Mitochondrial DNA: 1,000 genomes of 16.6 kb in nucleoids.

**Not included:** lipids as packed molecules (they are drawn by the viewer), metabolites, ions and water, free tRNAs
and other non-coding RNAs (RNA appears only as mRNA, nascent RNA and as parts of PDB assemblies such as ribosomes),
glycans and other post-translational modifications.

## Cell geometry

Compartments are signed-distance fields (16 nm grid; 8 nm for the Golgi) built from the COSEM segmentations of cell 1,
evaluated by one rule table that the pipeline and the viewer share.

- **Plasma membrane:** the refined cell-1 mask.
- **Nuclear envelope:** a midsurface fitted to the EM (membrane-model fit), with outer and inner membranes 34 nm apart;
  the perinuclear space lies between them.
- **Nuclear pores:** 2,696 pores of 45 nm radius: 300 at pores detected in the EM, the rest placed at random at least
  150 nm apart (EM detection is incomplete).
- **Nucleolus:** from the EM nucleolus segmentation (25 parts, 5.8 µm³), a region of the nucleoplasm without a membrane.
- **Nuclear speckles:** 30 spheres of 250 nm radius at the most chromatin-poor sites of the nucleus. They are not in
  the EM data.
- **Mitochondria:** 86 mitochondria (40.2 µm³) from the EM segmentation, with an 8 nm intermembrane space. The EM has no
  cristae label, so 40 of them received procedural lamellar cristae 70 to 100 nm apart, joined to the intermembrane
  space by crista junctions.
- **ER:** from the EM ER segmentation and prediction (1,090 µm² of membrane), cut back around the Golgi stack.
- **Endo-lysosomal system:** endosomes, lysosomes and vesicles of the EM merged into one compartment (27 objects lying
  mostly inside the Golgi stack removed).
- **Golgi:** the EM segmentation of cell 1 has almost no Golgi (0.09 µm³, at the edge of the imaged volume, where Golgi
  stacks are seen in the raw EM; most of the cell's Golgi probably lies beyond that edge). The main Golgi ribbon of cell 10
  of the same dataset (cisternae resolved in its membrane segmentation) was therefore copied next to cell 1's centrosome. The nucleus,
  mitochondria and cortex keep their space; the Golgi gives way there. Lumen 2.4 µm³, membrane 175 µm²; the space
  between cisternae is cytosol.
- **Centrosome:** a pair of centrioles placed near the microtubule-organising centre seen in the EM.

Each membrane has its own thickness (from published bilayer measurements). Peroxisomes and lipid droplets are not
part of the geometry.

## Localisation

Each protein gets compartment weights from annotation and measurement, then curated rules.

- **Sources:** HPA subcellular locations (Enhanced, Supported and Approved; main locations weight 1, additional 0.3) and
  UniProt subcellular-location text, blended 1:1.
- **Nucleus versus cytoplasm:** HPA nuclear/cytoplasmic categories set a target ratio, corrected for the nuclear
  background of the HPA annotations and combined with subcellular fractionation (Itzhak et al. 2016). The nuclear share stays
  between 0.1 and 0.9 unless two sources agree; histones and other chromatin-bound proteins are fully nuclear.
- **Membranes:** transmembrane proteins are placed only in membranes. Soluble proteins annotated to the ER, Golgi or
  endo-lysosomes go to the lumen only when they have a signal peptide, else to the cytosol. Single-pass type I/II
  proteins with plasma-membrane support go to the plasma membrane.
- **Proteins without a compartment in the geometry:** peroxisomal and lipid-droplet proteins go to the cytosol (soluble)
  or the ER membrane (transmembrane).

**Placement classes** (each is its own region; Colour by: Compartment lists them):

- Lipid-anchored proteins (myristoyl, palmitoyl, prenyl): a thin shell on the correct side of their membrane;
  GPI-anchored proteins on the outer side of the plasma membrane.
- Actin-binding proteins: the cortex, up to 150 nm under the plasma membrane.
- Peripheral membrane binders: a 20 nm shell on the cytosolic side of the plasma membrane, endo-lysosomes and Golgi.
- Nucleolar proteins (HPA nucleoli) and nuclear speckle proteins (for example SRSF splicing factors, SON, SRRM2): a share
  in the nucleolus or the speckles, capped by the space available. Nucleolin is an exception in this build (see Known limitations).
- Nuclear transport receptors and pore-associated proteins: a shell within 200 nm of a pore axis on both faces of the
  nuclear envelope, and FG-binding receptors in the pore channel.
- Pericentriolar material (within 400 nm of the centrioles), microtubule plus-end and lattice binders (bands along the
  microtubules), and intermediate-filament proteins in a cage within 300 nm of the nucleus. The viewer shows these as
  cytosol.
- Lamins: the lamina lattice (below) and a nucleoplasmic pool.

## Structures

- **Sources:** 660 species use PDB biological assemblies, 2,475 AlphaFold DB dimer models and 12,858 AlphaFold DB
  (v6) full-length single-chain models. 42 species without any model use a placeholder of the right size.
- **Disorder:** UniProt-annotated signal peptides, transit peptides and propeptides are removed first. Residues are
  disordered where the mean pLDDT over an 11-residue window is below 50 (runs shorter than 10 residues and
  transmembrane segments stay rigid). Proteins with more than 50 disordered residues keep their confident core as
  explicit residues plus one coarse blob per disordered segment (1.5 times the segment's volume); the others are
  complete. AlphaFold dimers get the same treatment per chain; residues a PDB structure does not show become blobs.
- **Assembly chains:** a PDB assembly is built from the chains mapped (SIFTS) to its subunits, plus the DNA or RNA of
  the nucleosome and the ribosome; other chains are left out.
- **Membrane orientation:** transmembrane proteins are oriented with their helices across the bilayer and the
  cytoplasmic side from UniProt topology. A PDB membrane assembly is used only if at least half of its transmembrane
  residues are resolved; membrane assemblies that cannot be oriented are not used.
- **Collision shapes:** each species has a sphere tree, one sphere per about 30 residues, refined to one per 15, 8 or 5
  residues when the coarse tree is more than 2.5 times the protein volume.

## Structures built before packing

These are placed first and treated as fixed obstacles by the packer.

- **Chromatin:** a genome-mapped polymer model of the diploid Jurkat genome (10 kb resolution), driven by Jurkat Hi-C
  (A/B compartments, loop extrusion at CTCF sites), lamina-associated domains, nucleolus-associated domains and the EM
  chromatin density. Nucleosomes (PDB 8GUK; repeat length about 203 bp, nucleosome-free regions from ATAC-seq) were
  placed along it with their DNA: linker DNA is built as explicit beads that join consecutive nucleosomes. 87% of the
  nucleosomes carry linker histone H1 and keep closed DNA entry and exit; the H1-free 13% are open (about 10 bp
  unwrapped at each end). A short Monte Carlo relaxation with face-to-face nucleosome attraction followed. RNA
  polymerase II on expressed genes with nascent RNA, CTCF and cohesin were added. Chromatin inside the nuclear speckles
  was removed (101,865 nucleosomes), because the speckles were added after the chromatin model was built, and so were
  the 3,298 nucleosomes whose centres fell in the perinuclear space. Of the placed nucleosome centres, 13 lie outside the
  nucleus.
- **Nuclear pores:** one NPC scaffold (PDB 7R5K) in each of the 2,696 pores.
- **Lamina:** a lattice of LMNB1, LMNB2 and LMNA rods under the inner nuclear membrane, clear of the pores and of
  chromatin. The lattice holds 473,872 lamins, 18.9% of the lamin copies; the rest are packed in the nucleoplasm.
- **Microtubules:** 1,360 microtubules (1,456 µm in total, about 78% of the length traced directly in the EM) as
  13-protofilament lattices of tubulin dimers, plus the two centrioles.
- **Cortical actin:** about 14 million actin subunits in filaments within 150 nm of the plasma membrane.
- **Polysomes:** 1.66 million ribosomes, 78% of the 2.13 million placed cytoplasmic ribosomes, sit on mRNA (1.49 million
  in chains of two or more). Ribosomes detected in the EM are placed at their measured positions and seed the chains;
  ER-bound ones stay next to the ER. The other 0.47 million 80S ribosomes are packed as free ribosomes.
- **mRNA:** threads through the polysomes and free mRNAs, one bead per 5 nucleotides.
- **ATP synthase:** 207,710 dimers (415,420 monomers, 68% of the dimers requested) in rows along the crista rims; the
  other 193,007 monomers are packed in the inner membrane.
- **Mitochondrial DNA:** nucleoids of about 1.4 genomes in the matrix.

## Packing

- The cell is cut into 7,485 cubic tiles of 500 nm. The copies of each species (minus those used by pre-placed
  structures) are split over tiles in proportion to each tile's volume or membrane area in the target region.
- Tiles are packed in eight checkerboard phases, so tiles packed at the same time never touch. Each tile sees the
  pre-placed structures (including the linker DNA beads) and the molecules of already packed neighbours within 47 nm
  (the largest molecule radius plus 1 nm).
- Within a tile, molecules are placed by random sequential addition with overlap tests on the sphere trees (up to 200
  tries per copy), in six rounds from the largest to the smallest molecules. Membrane proteins are placed on the
  membrane surface and aligned to its normal; shell proteins within their shell.
- Settings: no thinning; one short local relaxation of under-filled tiles, kept only if it adds mass; no
  interaction-based organisation (positions within a region are random).
- Copies that do not fit are not placed: 98.6% of copies and 97.9% of mass were placed (88.7 of 90.7 pg). The lowest
  fills by mass are the endo-lysosomal membrane (88%), the ER lumen (89%) and the mitochondrial outer membrane (92%),
  and among the thin shells the cytosolic Golgi shell (83%) and the lipid-anchored shell under the plasma membrane
  (86%). 67 species with at least 100 requested copies have less than half placed.

## Validation

Checks run on this build:

- **Overlaps, containment and orientation** (300 sampled tiles): no packed molecule overlaps another molecule by more
  than 0.5 nm, every molecule centre lies in its allowed compartment, and no membrane protein is inserted upside down
  (median tilt from the membrane normal below 0.01°, 98.3% below 1°).
- **Localisation** (placed copies, eight compartments): against OpenCell (1,297 proteins; used only to estimate the
  nuclear background of the HPA annotations) the agreement score is 0.83 (0.91 weighted by mass) and the largest
  compartment is annotated in 88% of proteins. Against a held-out half of the HPA annotations made in Jurkat cells
  (52 proteins) the score is 0.71 (0.83 by mass).
- **Densities:** macromolecular concentration (protein, rRNA and nucleosomal DNA) 168 mg/ml in the cytosol, 124 mg/ml in
  the nucleoplasm, 177 mg/ml in the mitochondrial matrix and 97 mg/ml in the ER lumen. Protein alone: 152 mg/ml in the
  cytosol and 112 mg/ml in the nucleoplasm.
- **Ribosome spacing:** the median nearest-neighbour distance between cytoplasmic ribosomes is 27.1 nm in the EM
  (730,960 detected ribosomes) and 33.8 nm in the model thinned to the same count (29.0 nm with all model ribosomes).
- **Chromatin versus the same cell's EM** (measured on the nucleosomes of this build): voxel correlation 0.66 at 250 nm
  smoothing and radial-profile correlation 0.83 (both fitted), 0.53 at 100 nm smoothing (held out). Compartment strength
  is 5.40 against 5.30 in Jurkat Hi-C (fitted), the contact-probability slope -1.28 against -1.13 (100 kb to 3 Mb), and
  the texture correlation length is shorter than in the EM (47 versus 162 nm, held out).
- **Nucleosomes** (whole nucleus): 181 µM in the nucleoplasm, nearest-neighbour distance 10.9 nm and consecutive
  nucleosomes 26.1 nm apart (medians), with a stacking peak at 7 nm in the pair distribution.
- **Copy-number consistency:** histone copies are 0.93 times the placed nucleosomes; nucleoporin copies 0.83 times the
  pores; ribosomal-protein copies 1.4 times the ribosome count estimated from the EM.

## What the viewer shows

- **Streaming:** the whole cell is stored as 102,492 tiles of 200 nm. Tiles are loaded around the view centre within a
  GPU budget (Detail: about 4, 8 or 16 million molecules); above the budget each tile shows a fixed subset of its
  molecules. Further out, cut faces show compartment colours.
- **Levels of detail:** one bead per residue or nucleotide when large on screen, then the sphere tree, then one sphere
  per molecule. Disorder blobs are drawn as clusters of beads, one per residue, filling the blob.
- **Polymers:** mRNA, linker DNA between nucleosomes, mitochondrial DNA and nascent RNA are drawn as threads.
- **Chromatin colours:** histone octamers orange, DNA (wrapped and linker) cream, linker histone H1 dark orange.
- **Lipids** are generated in the browser on the 8 nm membrane meshes of each tile (one lipid per 0.65 nm², masked by
  proteins), with one generic mammalian composition for every membrane: PC 45%, PE 20%, SM 10%, PS 8%, PI 5%, other
  12%. Cholesterol is not drawn. Lipids are an illustration, not part of the packed model.
- **Views:** Molecules (cut plane and slab), Organelles and Membranes (whole-cell surfaces); 13 guided views and a tour.
- **Colour by:** compartment palette, structure source (PDB or AlphaFold), AlphaFold confidence (per-residue pLDDT of
  the AlphaFold DB model; AlphaFold single proteins only), abundance (copies per cell), random per protein type, or
  every placement region.
- **Inspect and search:** click a molecule for its name, subunits, compartment, copies in the model, mass and structure
  source, and open its atomic model in Mol*. Search finds a protein and flies to its nearest copy.
- **Motion** (optional) is illustrative, not simulated.
- This build has no interaction-module colouring and no diffusion example.

## Known limitations

- Positions within a compartment are random: no binding partners, clusters or gradients beyond the placement classes
  and the pre-placed structures.
- One cell, one proteome dataset (from a different Jurkat culture), and a total protein mass of 100 pg set by
  assumption. About a third of the proteins with copies are imputed from RNA.
- Several structures are modelled rather than imaged: cristae, nuclear speckles, centrioles and 2,396 of the 2,696
  pores. The Golgi is imaged, but in another cell. The 16 nm geometry smooths features finer than that.
- Disordered segments are coarse blobs next to the confident core: their volume is set by rule and their shape and
  position are schematic.
- Chromatin lacks the second mode of nucleosome-triplet angles (about 85°) and of i to i+2 distances (about 28 nm)
  seen in cells; it would need more strongly unwrapped nucleosomes than the model has.
- SEC-MS suggests that about 31% of the protein mass is bound in complexes that the model shows as free monomers.
- 2.1% of the protein mass requested from the packer (1.9 pg) is not placed, nearly half of it in the cytosol, the rest mostly in the
  ER lumen, the cortex and the mitochondria. The perinuclear space is empty.
- Only 1 in 1.35 of the Golgi transmembrane-protein copies is requested, because the modelled Golgi membrane
  (175 µm²) is smaller than expected for this Golgi (236 µm²).
- Pre-placed structures are built, not packed: they can overlap each other locally (for example ribosomes within
  polysome chains, and linker DNA beads at the entry and exit of their nucleosomes).
- Intermediate filaments are not built as filaments; peroxisomes and lipid droplets are absent.
- The mRNA total is not calibrated by single-molecule counting.

**Build-content issues** (known for this build):

- Integrins are placed as monomers (ITGB1 89,511, ITGAL 30,041 and ITGB2 23,458 copies): no integrin heterodimer such
  as LFA-1 is assembled. A third of ITGB2 is instead paired with the lysosomal protein SCARB2 by the general AlphaFold
  dimer rule, a biologically implausible pair.
- The lamina lattice holds only 18.9% of the lamin copies; the rest are packed in the nucleoplasm.
- Nucleolin (NCL) is not placed in the nucleolus: a renamed gene symbol kept it from matching its RNA and HPA records,
  so it is split between the cytosol and the nucleoplasm (76 renamed genes, 0.47 pg, lack an RNA match).
- The copy-number edits were not applied, so CD3 is not capped by the TCR-CD3 complex (508,944 free CD3E beside 54,447
  TCR-CD3 complexes), and the plasma-membrane topology correction was not applied.
- Some species are strongly under-placed, mostly large or membrane proteins in crowded compartments (for example the
  inner-membrane protein IMMT, 2.6% of its copies).

## Data sources and licences

- Cell geometry: OpenOrganelle jrc_jurkat-1 (Janelia COSEM; FIB-SEM and segmentations), CC BY 4.0,
  doi:10.25378/janelia.13114211.
- Structures: RCSB Protein Data Bank (CC0) and AlphaFold DB v6 models and dimer predictions (CC BY 4.0); SIFTS.
- Proteins: UniProt (CC BY 4.0); complexes from the Complex Portal (EMBL-EBI); interactions from STRING v12 (CC BY
  4.0).
- Abundance: Geiger et al. 2012 Jurkat proteome (PRIDE PXD002395, Expression Atlas E-PROT-20); RNA from HPA v25
  (CC BY-SA 4.0), Expression Atlas E-MTAB-2706 and GEO GSE276689, GSE145453 and GSE301789.
- Complexes in cells: SEC-MS of Jurkat cells, Fossati et al. 2021 (PRIDE PXD018033) and Beltrao lab data.
- Localisation: HPA v25 subcellular annotations (CC BY-SA 4.0; annotation tables only) and Itzhak et al. 2016
  fractionation (CC BY 4.0). Validation: OpenCell.
- Chromatin: ENCODE Jurkat in situ Hi-C, LMNB1 DamID lamina-associated domains, ATAC-seq and ChIP-Atlas tracks.

The model and viewer data are licensed CC BY-NC 4.0; third-party data keep their own licences. Commercial use needs a
separate licence (contact Pedro Beltrao, ETH Zurich).

## Reproducibility

- Build `20261208-1d378e1-s20261115-v11chr` (release tag paper-jurkat-v11chr), pipeline commit 1d378e1, master seed
  20261115.
  Builds of the same commit and configuration are identical.
- Pipeline: [github.com/pedrobeltrao/wholecell](https://github.com/pedrobeltrao/wholecell). Viewer:
  [github.com/pedrobeltrao/wholecell-viewer](https://github.com/pedrobeltrao/wholecell-viewer).
- Viewer data (tiles, geometry, structure library):
  [huggingface.co/datasets/pedrobeltrao/wholecell-viewer-data](https://huggingface.co/datasets/pedrobeltrao/wholecell-viewer-data).
- Paper in preparation: Magnusson, Beltrao et al.
