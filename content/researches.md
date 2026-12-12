---
title: "Research projects"
---

# Research topics

This page offers a concise overview of my research endeavors, presented starting with the most recent work. I am open to discussions on these topics and beyond. Feel free to reach out to me at: [semin.kwak@sony.com](mailto:semin.kwak@sony.com).

{{% tile %}}

## Neural PDE surrogates

At Sony AI, I lead a team developing neural surrogates for partial differential equations, with semiconductor device (TCAD) simulation as the main application. Numerical TCAD solvers are accurate but slow; learned surrogates trained on solver outputs can replace many of those runs once they are accurate enough on real industrial data. Our recent work on a new surrogate method, developed during a six-month internship project I led, is currently under review at ICLR 2027.

{{< explainer id="pde-surrogate" >}}

{{% /tile %}}

{{% tile %}}

## Graph signal processing (GSP)

<img src="/images/gsp.jpg" alt="Graph signal processing" class="topic__image">

As a postdoctoral researcher at USC, I worked on Graph Signal Processing (GSP). This captivating domain bridges the gap between graph theory and signal processing. At its core, GSP aims to process signals defined on graphs, considering the irregular relationships inherent to such structures. This contrasts with traditional signal processing, which assumes signals are defined on a Euclidean domain. My work there focused on defining the graph Fourier transform for directed graphs, mirroring the Fourier transform's role in conventional signal processing.

{{% /tile %}}

{{% tile %}}

## Multivariate time-series forecasting

<img src="/images/newyork_traffic.png" alt="New York traffic" class="topic__image">

The primary focus of my research during my doctoral studies was predicting future sensor values in highway sensor networks.
Initially, I proposed a linear model capable of capturing the periodicity of traffic, establishing an analytic predictor. This model demonstrated superior predictive performance compared to existing models ([related paper](https://arxiv.org/pdf/2009.01016)).
Expanding on this research, under the assumption that traffic changes over time can be approximated by a diffusion model, I updated the predictor using Bayesian inference techniques, achieving even more impressive predictive results ([related paper](https://arxiv.org/pdf/2104.13414)).
Lastly, I further extended this research to implement a non-linear predictor through a graph neural network, which again displayed outstanding predictive performance in comparison to prior models ([related paper](https://ieeexplore.ieee.org/abstract/document/9922160), [github repository](https://github.com/semink/TwoResNet)).

{{% /tile %}}

{{% tile %}}

## Beam pattern synthesis of multiple antennas

<img src="/images/Waves-in-a-pond.jpg" alt="Waves in a pond" class="topic__image">

During my master's studies at the Korea Advanced Institute of Science and Technology (KAIST), I delved into the field of beamforming. At its core, beamforming can be likened to shaping wave propagation in a pond using multiple pebbles: the pebbles represent antennas, and the waves equate to electromagnetic wave propagation. The formation or "shape" of the beam is crucial in various applications. For instance, in 5G communication, where multiple antenna arrays facilitate rapid, targeted communication, it's essential to shape the beam to maximize power towards the desired user and minimize gain to others, as the beam might interfere with them ([related patent](https://patents.google.com/patent/US9634750B2/en)). This process is also termed as "beampattern synthesis" as it involves synthesizing patterns for each antenna ([related paper 1](https://ieeexplore.ieee.org/abstract/document/7386582/), [related paper 2](https://ieeexplore.ieee.org/abstract/document/8642818)).

{{% /tile %}}
