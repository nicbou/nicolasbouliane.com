---
title: It was not throttling
description: I was wrong, and I learned something about the internet
date_created: 2026-12-02
tags:
    - reference
---

I have a [home server](/projects/home-server) in Germany. When I accessed it from outside Europe, the connection speed slowed to a crawl. My server upload speed should be a few MB/s, but it got as slow as 30 KB/s.

I reproduced this problem from dozens of locations in Nepal, India, Singapore, Malaysia and Morocco.

This post was originally titled "Vodaphone is throttling your upload speed". It was wrong, and it stayed wrong for 2 years.

Now I have a magic chatbot that helps me diagnose problems and patiently answer a million questions as it does so.[^1] If you just want the fix, scroll to the end. If you want to *understand* the fix, enjoy the scenic route with me.

---

It's rather wonderful that we hurl untold amounts of information halfway around the world at lightspeed, and hardly ever need to think about how it all happens. However, as Joel Spolsky famously wrote, "all non-trivial abstractions, to some degree, are leaky." Today, the abstraction has sprung a leak and I got to peek at the insane complexity of it all.

The problem, it turns out, was distance plus a tiny amount of packet loss. On long network routes, you tend to lose more packets.[^2]

Servers have different strategies to react to packet losses. My home server's [strategy](https://en.wikipedia.org/wiki/CUBIC_TCP) was to assume that packet losses are caused by congestion on the network.

Concretely, my server reacted by sharply cutting the connection speed, then slowly rebuilding it until it found a speed that worked.[^3] This made sense in the 1990s, when packet loss was often caused by overwhelmed hardware. You just found a pace that it could handle. As hardware got better and routes got longer, that strategy became less effective.

To make it worse, the time it takes for the connection speed to recover is proportional to your ping. If you are 10 milliseconds away in Frankfurt, it takes n × 10 ms to return to normal speed. If you are in Kathmandu, 200 milliseconds away, it takes n × 200 ms - 20 times longer!

So to recap, on a longer route, we get more packet losses. We react to packet losses by throttling the connection. So on a longer route, we slow down more often *and* stay slow longer.

---

Anyhoo, the fix was to pick a more modern strategy for handling packet losses: [BBR](https://wiki.geant.org/pages/viewpage.action?pageId=121340614). This one does not treat packet losses as a network congestion issue, so it handles losses much better.

This is what I ran on the server to enable BBR:

```
echo "net.core.default_qdisc=fq" >> /etc/sysctl.conf
echo "net.ipv4.tcp_congestion_control=bbr" >> /etc/sysctl.conf
sysctl -p
```

The change instantly tripled my connection speed from Kathmandu to Berlin. It's slower than within Germany, but fast enough for 1080p streaming.

[^1]: Provided that you constantly remind it to "speak normal fucking English".
[^2]: [networkengineering.stackexchange.com](https://networkengineering.stackexchange.com/questions/2295/does-physical-distance-affect-download-speed), [wikipedia.org](https://en.wikipedia.org/wiki/Packet_loss#Acceptable_packet_loss)
[^3]: Technically, it cuts the *TCP congestion window size*, which has the effect of halving the connection's throughput. 