import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 개발 서버는 Windows 에서 띄우고, /api 는 WSL 의 스튜디오 API 로 넘겨요.
// 같은 네트워크의 다른 기기에서도 열 수 있게 모든 주소에서 받아요. 실제 접속 주소를 X-Forwarded-For 로
// 넘겨서, API 에 HEIMDALL_TOKEN 이 없으면 다른 기기의 /api 요청은 API 가 거절해요
// HEIMDALL_TLS_DIR 에 heimdall-studio cert 로 만든 인증서 폴더를 주면 https 로 열어요.
// 다른 기기의 비밀번호 · 쿠키가 암호화돼요. 프록시가 X-Forwarded-Proto 로 https 를 알려서 쿠키에 Secure 가 붙어요
const tlsDir = process.env.HEIMDALL_TLS_DIR;
const https = tlsDir
	? { cert: readFileSync(join(tlsDir, 'cert.pem')), key: readFileSync(join(tlsDir, 'key.pem')) }
	: undefined;

export default defineConfig({
	plugins: [react()],
	resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
	server: { host: true, https, proxy: { '/api': { target: 'http://127.0.0.1:8400', xfwd: true } } },
	// 학습 화면 조각(amCharts 포함 약 510kB)은 그 화면을 열 때만 불러와서 첫 화면 크기와 상관없어요
	build: { chunkSizeWarningLimit: 600 },
});
