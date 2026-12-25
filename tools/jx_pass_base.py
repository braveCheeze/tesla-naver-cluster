"""v434 '두 번째 출구' 그림의 밑그림 (운전자 2026-12-26 '하지말라는거보다 더 좋은 방법 없나 … 그림으로 설명'):
네이버가 첫 출구를 지나기 전에 띄우는 그림(서초IC · 신갈 · 안산분기점)과 같은 구도 — 회색 첫 출구가 앞에서 오른쪽으로 빠지고, 초록 길은 그 옆을 곧게 지나 다음 출구로 돌아 나간다.
글자(판 · 차로 이름)는 앱이 얹는다. 출력: tools/icon-src/ref/junc_pass2.png (1024 정사각형, 위 1/4 은 앱이 자름)"""
import os
from PIL import Image, ImageDraw
W = 1024; K = 2; HZ = 500; CX = 470; S = 236
ASP, GRN, WHT, GRS, SKY, WAL, TRE = (74, 79, 87), (0, 200, 83), (250, 250, 250), (128, 170, 96), (150, 200, 240), (178, 182, 186), (62, 110, 62)
s1 = lambda Z: 4.2 * max(0, Z - 1.32) ** 1.75          # 첫 출구
s2 = lambda Z: 1.9 * max(0, Z - 2.7) ** 2.0            # 우리 출구
s0 = lambda Z: 0
def P(X, Z): return ((CX + X * S / Z) * K, (HZ + 524 / Z) * K)
def zs(a, b, n=90): return [1 / (1 / a + (1 / b - 1 / a) * i / n) for i in range(n + 1)]
def strip(x0, x1, sh, a=0.97, b=40): z = zs(a, b); return [P(x0 + sh(t), t) for t in z] + [P(x1 + sh(t), t) for t in reversed(z)]
def main():
    im = Image.new('RGB', (W * K, W * K), SKY); d = ImageDraw.Draw(im)
    d.rectangle([0, HZ * K, W * K, W * K], fill=GRS)
    d.polygon([(0, HZ * K), (0, 452 * K), (180 * K, 470 * K), (400 * K, 462 * K), (700 * K, 474 * K), (W * K, 446 * K), (W * K, HZ * K)], fill=TRE)
    A = (-2.2, -1.13, -0.06)                              # 곧은 차로 둘
    G = (-0.06, 1.0); E = (1.0, 2.0)
    d.polygon(strip(E[0] - .06, E[1] + .16, s1, b=3.4), fill=ASP)
    d.polygon(strip(G[0], G[1] + .12, s2, b=9), fill=ASP)
    d.polygon(strip(A[0] - .22, A[2] + .02, s0), fill=ASP)
    d.polygon(strip(A[2], G[1], s0, b=3.1), fill=ASP)
    d.polygon(strip(A[0] - .34, A[0] - .24, s0), fill=WAL)
    d.polygon(strip(G[0] + .05, G[1] - .05, s2, b=9), fill=GRN)
    # 빗금 섬 둘
    def gore(xa, sa, xb, sb, a, b, w):
        z = zs(a, b, 26)
        d.polygon([P(xa + sa(t), t) for t in z] + [P(xb + sb(t), t) for t in reversed(z)], fill=ASP)
        for i in range(2, len(z) - 1, 3):
            d.line([P(xa + sa(z[i]), z[i]), P(xb + sb(z[i - 2]), z[i - 2])], fill=WHT, width=w)
        d.line([P(xa + sa(t), t) for t in z], fill=WHT, width=w + 1); d.line([P(xb + sb(t), t) for t in z], fill=WHT, width=w + 1)
    gore(G[1] + .03, s2, E[0] - .02, s1, 1.36, 1.86, 7)
    gore(A[2] + .03, s0, G[0], s2, 2.78, 3.9, 4)
    # 차선
    def line(x, sh, a, b, w, dash=None):
        z = zs(a, b, 240)
        for i in range(len(z) - 1):
            if dash and int((z[i] * 10) / dash) % 2: continue
            t = z[i]; d.polygon([P(x - w + sh(t), t), P(x + w + sh(t), t), P(x + w + sh(z[i + 1]), z[i + 1]), P(x - w + sh(z[i + 1]), z[i + 1])], fill=WHT)
    line(A[0] - .1, s0, .97, 30, .022); line(A[1], s0, .97, 30, .02, 3); line(A[2], s0, .97, 2.78, .02, 3); line(A[2] + .02, s0, 2.78, 30, .022)
    line(G[1], s2, .97, 1.36, .024); line(G[1] + .02, s2, 1.86, 9, .024); line(G[0], s2, 3.9, 9, .024)
    line(E[0] - .02, s1, 1.86, 3.4, .022); line(E[1] + .02, s1, .97, 3.4, .022)
    # 화살표
    def arrow(x, sh, z0, z1, bend=0):
        zz = zs(z0, z1, 12); w = .055
        m = zz[8]
        c = lambda t: x + sh(t) + bend * max(0, (t - z0) / (z1 - z0)) ** 2
        d.polygon([P(c(t) - w, t) for t in zz[:9]] + [P(c(t) + w, t) for t in reversed(zz[:9])], fill=WHT)
        d.polygon([P(c(m) - .16, m), P(c(m) + .16, m), P(c(z1) + bend * .1, z1)], fill=WHT)
    for x in (-1.66, -.6): arrow(x, s0, 1.28, 1.62)
    arrow(.47, s2, 1.28, 1.62); 
    # 첫 출구: 오른쪽으로 꺾는 화살표 (↱)
    d.polygon([P(1.33, 1.17), P(1.33, 1.42), P(1.6, 1.42), P(1.6, 1.5), P(1.84, 1.375), P(1.6, 1.265), P(1.6, 1.335), P(1.45, 1.335), P(1.45, 1.17)], fill=WHT)
    # 판 둘: 가운데 = 우리 출구(멀리), 오른쪽 = 첫 출구(가까이)
    def board(x0, y0, x1, y1, pole):
        d.rectangle([pole * K - 5, y0 * K, pole * K + 5, (y1 + 90) * K], fill=(150, 154, 158))
        d.rectangle([x0 * K, y0 * K, x1 * K, y1 * K], fill=(11, 122, 67), outline=WHT, width=5)
    board(352, 306, 640, 440, 622); board(716, 306, 1004, 440, 986)
    im = im.resize((W, W), Image.LANCZOS)
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icon-src', 'ref', 'junc_pass2.png'); im.save(p); print(p)
if __name__ == '__main__': main()
