# FMCW-Sim manuscript and experiment supplement

**FMCW-Sim: Continuous-time simulation and verification of Doppler LiDAR for robot motion estimation**

[Simulator revision](https://github.com/Hsief/FMCW-simulator/tree/a4d77ded012bc49e3846a3e385d9e2322dbfecc1) · [Windows build](https://github.com/Hsief/FMCW-simulator/actions/runs/49115871749/artifacts/16677032942) · [Manuscript builds](https://github.com/Hsief/FMCW-simulator/actions/workflows/paper.yml) · [中文实验报告](../docs/p0/RESULTS.zh-CN.md)

## Check the results

From the checkout root, run the following with Python 3.11 or 3.12. The first three commands use the standard library. The public checks recompute paired contrasts, simulation averages and decisions from aggregate records and archived confidence limits. The [full replay](../docs/p0/README.md) uses the original provider files to compute those limits.

~~~sh
python -B docs/examples/check_p0.py
python -B docs/p0/check.py --rerun docs/p0
python -B docs/reliability/hand_check.py
python -m pip install numpy==1.26.4 matplotlib==3.9.2
python -B paper/figures.py
~~~

The first figure reconstructs an occlusion and resolves signed optical beats. The other two compare recorded-ray experiments using the tables in [docs/p0](../docs/p0). See [native reconstruction](../docs/reliability/native-windows.json), [optical sweep](../docs/reliability/chirps.json) and [paired odometry](../docs/official/paired.json) for the separate synthetic trials. The supplement contains no recorded point clouds or empirical donor banks.

## Compile the manuscript

Use TeX Live with elsarticle, Latin Modern, amsmath, booktabs and hyperref. From a source checkout, first generate the plots and enter the paper directory. The editable archive already contains the three figure PDFs, so run the four commands directly beside manuscript.tex.

~~~sh
pdflatex -no-shell-escape -halt-on-error manuscript.tex
bibtex manuscript
pdflatex -no-shell-escape -halt-on-error manuscript.tex
pdflatex -no-shell-escape -halt-on-error manuscript.tex
~~~

The [workflow](../.github/workflows/paper.yml) also checks citations and layout, then produces a PDF, LaTeX sources, page previews and supporting files. The paper cites the fixed simulator revision. Later changes to the supplement and packaging are tracked separately.

## Author review

This is an English research manuscript for SoftwareX. Before submission, supply approved author names, affiliations, corresponding author and contact address, CRediT roles, funding and competing-interest declarations. Describe the actual use of AI for coding, analysis and writing, identify the tools and state who verified the work. Confirm the current [author guide](https://www.sciencedirect.com/journal/softwarex/publish/guide-for-authors), software archive identifier and rights for any additional data. The issue tracker serves as the public support channel. The paper has not been submitted.
