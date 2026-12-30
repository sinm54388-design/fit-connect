    // Register a network-only service worker: never cache private member/API data.
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}), { once: true });
    }
    // --- Date & Clipboard Helpers ---
    function getTodayKST() {
      const now = new Date();
      return new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
    }
    function shiftDateStr(dateStr, offset) {
      const d = new Date(dateStr + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + offset);
      return d.toISOString().slice(0, 10);
    }
    function daysBetween(olderStr, newerStr) {
      if (!olderStr) return 99;
      const a = new Date(olderStr + 'T00:00:00Z').getTime();
      const b = new Date(newerStr + 'T00:00:00Z').getTime();
      return Math.floor((b - a) / 86400000);
    }
    function nowTimeHHMM() {
      const d = new Date();
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    function formatMMSS(sec) {
      const s = Math.max(0, Math.floor(sec));
      const m = Math.floor(s / 60);
      const r = s % 60;
      return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }
    function buildWeekDays(anchorDate) {
      const d = new Date(anchorDate + 'T00:00:00Z');
      const sun = shiftDateStr(anchorDate, -d.getUTCDay());
      const labels = ['일', '월', '화', '수', '목', '금', '토'];
      return labels.map((day, i) => {
        const full = shiftDateStr(sun, i);
        return { day, date: Number(full.slice(8, 10)), fullDate: full };
      });
    }
    async function copyTextSafe(text) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {}
      return fallbackCopy(text);
    }
    function fallbackCopy(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.readOnly = true;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      try {
        ta.select();
        ta.setSelectionRange(0, text.length);
        return document.execCommand('copy') === true;
      } catch {
        return false;
      } finally {
        ta.remove();
      }
    }
    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/`/g, '&#96;');
    }

    const COACH_QUICK_REPLIES = [
      '스쿼트 첫 세트는 발뒤꿈치가 바닥에 닿는 깊이까지만 앉아보세요. 그 깊이를 마지막 반복까지 유지해 주세요.',
      '랫풀다운은 손잡이가 위로 돌아갈 때 속도를 줄여보세요. 손잡이가 몸을 끌고 올라가지 않게 천천히 팔을 펴주세요.',
      '한쪽씩 하는 운동은 양쪽 모두 같은 무게와 횟수로 해보세요. 균형 잡기 어려운 쪽을 일지에 남겨주세요.',
      '마지막 세트가 끝나면 무게와 실제로 한 횟수를 적어주세요. 같은 무게로 다음 운동을 할 때 비교할 수 있어요.',
      '레그프레스는 내려올 때 엉덩이가 등받이에서 뜨기 전까지만 접어보세요. 그 위치에서 다시 밀어주세요.',
      '푸시업은 가슴과 골반이 함께 내려가게 해보세요. 한 번 내려갔다 올라올 때 몸 전체가 같이 움직이는지 확인해 주세요.',
      '체스트 프레스를 시작하기 전에 좌석 높이를 맞춰주세요. 수업에서 맞춘 좌석 번호를 기록해 두면 다음에도 같은 높이에서 시작할 수 있어요.',
      '세트 사이에 휴대폰 타이머로 쉬는 시간을 맞춰보세요. 마지막 세트까지 반복 횟수가 얼마나 유지되는지 확인해 주세요.',
      '덤벨 로우는 덤벨을 내릴 때 몸통이 덤벨 쪽으로 돌아가지 않게 해보세요. 준비 세트에서 먼저 확인해 주세요.',
      '루마니안 데드리프트는 엉덩이를 뒤로 보내며 덤벨을 다리 가까이 내려보세요. 허벅지 뒤가 당기는 범위에서 올라오면 돼요.',
      '리버스 런지는 뒷발을 디딜 위치를 먼저 정해보세요. 매번 같은 자리를 밟으면 좌우의 균형을 비교하기 쉬워요.',
      '운동 일지에 마지막 세트가 끝났을 때 몇 번 더 할 수 있었을지 적어주세요. 다음 운동 무게를 정할 때 참고할게요.',
      '힙 스러스트는 양발을 바닥에 고르게 누르며 엉덩이를 들어 올려보세요. 위에서 잠깐 멈췄다가 내려와 주세요.',
      '스텝업은 올라가는 발의 발바닥 전체를 발판에 올려놓고 시작해 보세요. 내려올 때도 속도를 줄여주세요.',
      '플랭크는 자세를 잡은 뒤에도 숨을 편하게 쉴 수 있는지 확인해 주세요. 편하게 유지한 시간을 기록해 주세요.',
      '지난 수업에서 연습한 동작을 오늘 첫 준비 세트에서 다시 해보세요. 기억하기 어려웠던 자세가 있다면 한 줄만 적어주세요.'
    ];

    const COACH_FEEDBACK_EXAMPLES = [
      '스쿼트 마지막에 발뒤꿈치가 들린다면 다음 세트는 앉는 깊이를 조금 줄여보세요. 발뒤꿈치가 끝까지 닿았는지 확인해 주세요.',
      '랫풀다운에서 몸을 크게 뒤로 젖혀야 바가 내려온다면 무게를 한 단계 낮춰보세요. 상체 기울기를 유지한 채 몇 번 할 수 있었는지 적어주세요.',
      '스플릿 스쿼트에서 한쪽만 자꾸 흔들린다면 다음 운동은 그쪽부터 해보세요. 반대쪽도 균형을 유지하며 성공한 횟수만큼 맞춰주세요.',
      '목표 횟수를 채웠고 마지막까지 처음과 같은 범위로 움직였다면, 다음번엔 같은 무게에서 한 번 더 해보세요. 실제로 한 횟수를 남겨주세요.',
      '레그프레스에서 내려올 때 허리가 등받이에서 뜬다면 다음 반복은 조금 덜 내려와 보세요. 엉덩이와 허리가 등받이에 닿는 범위에서 움직여 주세요.',
      '푸시업 마지막에 골반이 먼저 내려간다면 손을 한 단계 높은 지지대에 올려보세요. 가슴과 골반이 같이 움직인 횟수를 적어주세요.',
      '체스트 프레스에서 끝으로 갈수록 어깨가 귀 쪽으로 올라간다면 무게를 한 단계 낮춰보세요. 어깨 위치를 유지한 채 목표 횟수가 가능한지 확인해 주세요.',
      '같은 무게에서 두 번째 세트의 횟수가 크게 줄었다면 다음 세트 전에 30초 정도 더 쉬어보세요. 쉰 시간과 반복 횟수를 같이 남겨주세요.',
      '덤벨 로우에서 반복할수록 몸통이 돌아간다면 다음 세트는 더 가벼운 덤벨로 해보세요. 몸통이 돌아가지 않는 범위까지만 팔을 당겨주세요.',
      '루마니안 데드리프트에서 덤벨이 몸에서 멀어진다면 다음 준비 세트는 덤벨을 다리 가까이 내려보세요. 그 위치를 유지할 수 있는 깊이까지만 내려가 주세요.',
      '리버스 런지에서 뒷발 위치가 계속 바뀐다면 바닥의 선을 기준으로 삼아보세요. 양쪽 모두 같은 거리를 디뎠을 때 어느 쪽이 더 흔들리는지 알려주세요.',
      '목표 횟수 전에 움직이는 범위가 짧아졌다면 다음 세트는 무게를 한 단계 낮춰보세요. 첫 반복과 같은 범위로 몇 번 했는지 기록해 주세요.',
      '힙 스러스트 끝에서 허리가 더 젖혀진다면 다음 반복은 엉덩이를 조금 낮은 위치에서 멈춰보세요. 허리를 젖히지 않고 엉덩이에 힘을 줄 수 있는 높이를 찾아요.',
      '스텝업에서 바닥에 남은 발로 강하게 밀게 된다면 한 단계 낮은 발판을 써보세요. 올라가 있는 발에 힘을 싣고 올라갈 수 있는지 확인해 주세요.',
      '플랭크 중간부터 숨을 참게 된다면 다음 세트는 유지 시간을 줄여보세요. 끝까지 숨을 고르게 쉴 수 있었던 시간을 기록해 주세요.',
      '혼자 할 때 수업에서 잡은 자세가 잘 기억나지 않으면, 첫 준비 세트를 짧게 찍어 보내주세요. 다음 수업에서 시작 자세부터 같이 맞춰볼게요.'
    ];

    const COACH_DAILY_HABIT_REPLIES = [
      '배달 앱에서 메뉴를 고를 때 닭고기·생선·두부처럼 단백질이 들어 있는 메뉴를 먼저 골라보세요. 채소 반찬도 하나 곁들이면 한 끼 구성이 쉬워요.',
      '과자나 견과류를 먹을 땐 먹을 만큼만 작은 그릇에 덜어보세요. 봉지째 먹을 때보다 내가 얼마나 먹었는지 알기 쉬워요.',
      '아침이 바쁘다면 전날 저녁에 삶은 달걀이나 플레인 요거트, 과일처럼 바로 챙길 수 있는 음식을 준비해 두세요.',
      '오늘 점심이 끝나면 앉기 전에 10분 정도 걸어보세요. 시간이 짧다면 건물 주변을 한 바퀴 도는 것부터 해도 좋아요.',
      '식단 기록이 번거로운 날에는 첫입 먹기 전에 사진 한 장만 찍어주세요. 다음 수업에서 평소 한 끼 구성을 같이 살펴볼게요.',
      '카페에 갈 때 평소 달콤한 음료를 마신다면, 오늘 한 잔은 시럽을 줄이거나 무가당으로 주문해 보세요.',
      '저녁이 늦어지는 날은 오후에 과일과 플레인 요거트처럼 챙기기 쉬운 간식을 미리 준비해 보세요.',
      '구내식당에서는 평소 먹는 밥과 메인 반찬에 채소 반찬 한 가지를 곁들여 보세요. 오늘 한 끼부터 해보면 돼요.',
      '외식 약속이 있는 날에도 앞 끼니는 평소처럼 챙겨보세요. 식당에 가기 전 지나치게 배고픈 상태를 피하는 데 도움이 돼요.',
      '물 마시는 걸 자주 잊는다면 자리에 앉을 때 물병을 눈앞에 두세요. 점심 먹고 돌아올 때 한 번 채워보세요.',
      '편의점에서 한 끼를 해결한다면, 주먹밥에 달걀이나 두부 같은 반찬 한 가지를 곁들여 보세요.',
      '하루 종일 앉아 있는 날엔 점심 뒤나 퇴근 전에 5분 걸을 시간 하나를 잡아보세요. 실제로 걸었던 시간대를 기억해 두세요.',
      '한 그릇 음식을 배달시키면 처음에 먹을 양을 접시에 담아보세요. 남은 음식은 다음 끼니에 먹을 수 있게 덜어두세요.',
      '오늘 한 끼는 휴대폰을 내려놓고 중간에 잠깐 쉬어보세요. 다시 먹기 전에 지금 어느 정도 배부른지 살펴보세요.',
      '늦게까지 일하는 날에는 퇴근 전에 저녁 메뉴를 정해두세요. 집에 가서 바로 먹을 수 있는 조합이면 더 편해요.',
      '회식에서 술을 마실 땐 술 사이에 물 한 잔을 곁들여 보세요. 내가 편하게 지킬 수 있는 속도로 마셔요.',
      '오늘 식단에서 내일도 쉽게 반복할 수 있는 한 가지를 골라보세요. 예를 들어 점심에 채소 반찬 하나 곁들이기부터 해보세요.'
    ];

    const COACH_DAILY_HABIT_FEEDBACK = [
      '오후마다 단 간식이 당긴다면 점심을 먹은 시각과 간식이 당긴 시각을 같이 적어보세요. 간격이 길었다면 다음번엔 오후 간식을 미리 챙겨봐요.',
      '샐러드만 먹은 날 금방 배고팠다면, 다음에는 달걀이나 두부에 고구마 같은 곁들임을 더해보세요. 오후에 배고픈 시각이 달라졌는지 알려주세요.',
      '외식한 날 평소보다 많이 먹었다면 다음 끼니에는 평소 먹던 시간과 구성으로 돌아와 보세요. 배고픔이 어땠는지 한 줄만 남겨주세요.',
      '야식이 늦게 일하는 날에 몰린다면 오후 간식이나 퇴근 전 간단한 식사를 한 번 챙겨보세요. 집에 도착했을 때 허기가 어땠는지 살펴봐요.',
      '주말마다 걷기가 빠진다면 일요일 점심 뒤처럼 이미 있는 일정에 붙여보세요. 10분 정도 걸어보고 그 시간대가 편했는지 알려주세요.',
      '식단 사진만 보면 양이 가늠하기 어려울 때가 있어요. 다음 기록에는 밥 반 공기, 달걀 두 개처럼 눈으로 셀 수 있는 단위를 한 가지만 적어주세요.',
      '간식이 책상 위에 있을 때 자주 손이 간다면, 먹을 분량만 꺼내두고 나머지는 서랍에 넣어보세요. 다음 날 간식을 몇 번 먹었는지 비교해봐요.',
      '퇴근 후 배달을 고르기까지 시간이 오래 걸린다면, 다음번에 바로 주문할 수 있는 메뉴 두 가지를 즐겨찾기에 넣어보세요. 바쁜 날에도 고르기 편했는지 알려주세요.',
      '점심에 면만 먹고 오후에 금방 배고팠다면 다음엔 달걀이나 살코기가 함께 들어 있는 메뉴를 골라보세요. 허기가 느껴지는 시점을 비교해 주세요.',
      '음료 때문에 식단 조정이 어렵다면 매일 마시는 음료 중 바꾸기 쉬운 한 잔부터 골라보세요. 시럽을 한 번 줄여보고 계속 마실 수 있을 만큼 괜찮았는지 알려주세요.',
      '퇴근 뒤에 걸으려다가 자주 놓친다면 점심 뒤로 옮겨보세요. 이번 주에 실제로 걸을 수 있었던 시간대로 다음 계획을 잡아봐요.',
      '아침을 건너뛴 날 점심을 급하게 먹는다면, 전날 준비한 요거트와 과일처럼 간단한 걸 아침에 챙겨보세요. 점심 때 허기가 어땠는지 비교해 주세요.',
      '식사 뒤에 바로 한 번 더 먹게 된다면 첫 접시를 먹고 잠깐 멈춰보세요. 아직 배고픈지 살펴보고 더 먹을 분량을 정해봐요.',
      '주말엔 식단을 적기 어렵다면 많이 바뀌는 끼니 하나만 사진을 찍어주세요. 주중과 어떤 점이 달랐는지 같이 볼게요.',
      '늦게 자는 날 밤에 간식을 더 먹게 된다면, 이번 주 하루만 평소보다 30분 일찍 잠자리에 들어보세요. 그날 밤과 다음 날 아침에 허기가 어땠는지 알려주세요.',
      '외식에서 채소를 챙기기 어려웠다면 다음엔 함께 주문하기 쉬운 반찬이나 메뉴 한 가지를 미리 골라보세요. 실제로 챙길 수 있었는지 알려주세요.',
      '하루 체중 숫자가 올라 신경 쓰인다면, 다음 주에는 아침 기상 후처럼 비슷한 조건에서 잰 기록을 모아봐요. 다음 상담 때 여러 날의 흐름을 함께 볼게요.'
    ];

    // Member-facing tips are independent of trainer reply templates. No promised follow-up or response requests.
    const MEMBER_HOME_HABIT_TIPS = [
      "배달 앱에서 메뉴를 고를 때 닭고기·생선·두부처럼 단백질이 들어 있는 메뉴를 먼저 골라보세요. 채소 반찬도 하나 곁들이면 한 끼 구성이 쉬워요.",
      "과자나 견과류를 먹을 땐 먹을 만큼만 작은 그릇에 덜어보세요. 봉지째 먹을 때보다 내가 얼마나 먹었는지 알기 쉬워요.",
      "아침이 바쁘다면 전날 저녁에 삶은 달걀이나 플레인 요거트, 과일처럼 바로 챙길 수 있는 음식을 준비해 두세요.",
      "오늘 점심이 끝나면 앉기 전에 10분 정도 걸어보세요. 시간이 짧다면 건물 주변을 한 바퀴 도는 것부터 해도 좋아요.",
      "식단 기록이 번거로운 날에는 사진 한 장으로 스스로 한 끼 구성을 돌아보는 방법도 있어요.",
      "카페에 갈 때 평소 달콤한 음료를 마신다면, 오늘 한 잔은 시럽을 줄이거나 무가당으로 주문해 보세요.",
      "저녁이 늦어지는 날은 오후에 과일과 플레인 요거트처럼 챙기기 쉬운 간식을 미리 준비해 보세요.",
      "구내식당에서는 평소 먹는 밥과 메인 반찬에 채소 반찬 한 가지를 곁들여 보세요. 오늘 한 끼부터 해보면 돼요.",
      "외식 약속이 있는 날에도 앞 끼니는 평소처럼 챙겨보세요. 식당에 가기 전 지나치게 배고픈 상태를 피하는 데 도움이 돼요.",
      "물 마시는 걸 자주 잊는다면 자리에 앉을 때 물병을 눈앞에 두세요. 점심 먹고 돌아올 때 한 번 채워보세요.",
      "편의점에서 한 끼를 해결한다면, 주먹밥에 달걀이나 두부 같은 반찬 한 가지를 곁들여 보세요.",
      "하루 종일 앉아 있는 날엔 점심 뒤나 퇴근 전에 5분 걸을 시간 하나를 잡아보세요. 실제로 걸었던 시간대를 기억해 두세요.",
      "한 그릇 음식을 배달시키면 처음에 먹을 양을 접시에 담아보세요. 남은 음식은 다음 끼니에 먹을 수 있게 덜어두세요.",
      "오늘 한 끼는 휴대폰을 내려놓고 중간에 잠깐 쉬어보세요. 다시 먹기 전에 지금 어느 정도 배부른지 살펴보세요.",
      "늦게까지 일하는 날에는 퇴근 전에 저녁 메뉴를 정해두세요. 집에 가서 바로 먹을 수 있는 조합이면 더 편해요.",
      "회식에서 술을 마실 땐 술 사이에 물 한 잔을 곁들여 보세요. 내가 편하게 지킬 수 있는 속도로 마셔요.",
      "오늘 식단에서 내일도 쉽게 반복할 수 있는 한 가지를 골라보세요. 예를 들어 점심에 채소 반찬 하나 곁들이기부터 해보세요.",
      "오후마다 단 간식이 당긴다면 점심을 먹은 시각과 간식이 당긴 시각을 같이 적어보세요. 간격이 길었다면 다음번엔 오후 간식을 미리 챙겨봐요.",
      "샐러드만 먹은 날 금방 배고팠다면, 다음에는 달걀이나 두부에 고구마 같은 곁들임을 더해보세요. 오후에 배고픈 시각이 달라졌는지 스스로 살펴봐요.",
      "외식한 날 평소보다 많이 먹었다면 다음 끼니에는 평소 먹던 시간과 구성으로 돌아와 보세요.",
      "야식이 늦게 일하는 날에 몰린다면 오후 간식이나 퇴근 전 간단한 식사를 한 번 챙겨보세요. 집에 도착했을 때 허기가 어땠는지 살펴봐요.",
      "주말마다 걷기가 빠진다면 일요일 점심 뒤처럼 이미 있는 일정에 붙여보세요. 걷기 편한 시간대를 찾아봐요.",
      "나중에 식단을 돌아보기 편하도록 기억하기 쉬운 음식 이름이나 분량을 간단히 기록해요.",
      "간식이 책상 위에 있을 때 자주 손이 간다면, 먹을 분량만 꺼내두고 나머지는 서랍에 넣어보세요. 다음 날 간식을 몇 번 먹었는지 비교해봐요.",
      "퇴근 후 배달을 고르기까지 시간이 오래 걸린다면, 다음번에 바로 주문할 수 있는 메뉴 두 가지를 즐겨찾기에 넣어보세요.",
      "점심에 면만 먹고 오후에 금방 배고팠다면 다음엔 달걀이나 살코기가 함께 들어 있는 메뉴를 골라보세요. 허기가 느껴지는 시점을 스스로 살펴봐요.",
      "음료 때문에 식단 조정이 어렵다면 매일 마시는 음료 중 바꾸기 쉬운 한 잔부터 골라보세요. 부담 없이 이어갈 수 있는 선택을 찾아요.",
      "퇴근 뒤에 걸으려다가 자주 놓친다면 점심 뒤로 옮겨보세요. 이번 주에 실제로 걸을 수 있었던 시간대로 다음 계획을 잡아봐요.",
      "아침을 건너뛴 날 점심을 급하게 먹는다면, 전날 준비한 요거트와 과일처럼 간단한 걸 아침에 챙겨보세요.",
      "식사 뒤에 바로 한 번 더 먹게 된다면 첫 접시를 먹고 잠깐 멈춰보세요. 아직 배고픈지 살펴보고 더 먹을 분량을 정해봐요.",
      "주말엔 식단을 적기 어렵다면 기억하고 싶은 끼니 하나만 간단히 기록해도 좋아요.",
      "늦게 자는 날에는 평소보다 여유 있게 잠자리에 드는 등 편하게 이어갈 수 있는 저녁 습관을 찾아봐요.",
      "외식에서 채소를 챙기기 어려웠다면 다음엔 함께 주문하기 쉬운 반찬이나 메뉴 한 가지를 미리 골라보세요.",
      "하루 체중 숫자에만 집중하기보다 비슷한 조건에서 측정한 여러 날의 흐름을 스스로 살펴봐요."
    ];
    const WORKOUT_POINT_WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    // Curated technique guidance, not a diagnosis or a claim about a member's form.
    // Specific variations precede broader names. Each cue states an aim and a
    // practical way to check it; the selected exercise must be in the diary or verified recent history.
    const WORKOUT_GUIDANCE = [
      [/레그프레스|legpress/, [
        '허벅지와 엉덩이에 힘을 전달하는 것이 목표예요. 발 전체로 발판을 누르고, 골반이 등받이에서 움직이기 직전까지만 내려와요. 깊이보다 골반 위치를 유지하는 범위를 우선해요.',
        '발판을 밀 때 무릎과 발끝이 같은 방향으로 움직이게 해요. 발뒤꿈치가 들리거나 골반이 말리면 범위를 조금 줄이고 같은 궤적으로 반복해요.'
      ], "발 전체로 발판을 밀어보세요."],
      [/레그(?:익스텐션|익스텐숀|엑스텐션)|legextension/, [
        '허벅지 앞쪽으로 무릎을 펴는 동작을 연습해요. 엉덩이와 등을 좌석에 안정시키고, 무릎을 펴는 구간과 내리는 구간 모두 반동 없이 제어해요.',
        '기구의 회전축과 무릎 위치가 잘 맞는지 먼저 확인해요. 무게를 던지듯 올리기보다 편안한 범위에서 허벅지 앞쪽의 긴장을 유지해요.'
      ], "무릎을 펴고 내릴 때도 천천히 버텨보세요."],
      [/레그(?:컬|컬링)|legcurl/, [
        '햄스트링으로 무릎을 굽히는 동작이에요. 골반을 패드에 안정시키고 허리가 들리지 않는 범위에서 발뒤꿈치를 당겨요. 돌아갈 때도 무게를 제어해요.',
        '엉덩이를 움직여 반동을 만들기보다 무릎 관절의 움직임에 집중해요. 같은 속도와 범위로 반복할 수 있는 무게를 사용해요.'
      ], "골반은 패드에 두고 무릎을 접어보세요."],
      [/카프|calfraise/, [
        '종아리로 발목을 움직이는 것이 목표예요. 앞발로 지지면을 누르며 뒤꿈치를 들어 올리고, 편안한 범위까지 천천히 내려와요. 몸통 반동은 줄여요.',
        '발목이 안팎으로 크게 흔들리지 않게 발에 압력을 고르게 분산해요. 올라갈 때와 내려올 때 모두 같은 경로를 유지해요.'
      ], "발뒤꿈치를 올렸다가 천천히 내려보세요."],
      [/불가리안|스플릿스쿼트|런지|스텝업|splitsquat|lunge|stepup/, [
        '한쪽 다리로 힘을 전달하면서 골반을 안정시키는 연습이에요. 지지하는 발 전체를 누르고 무릎을 발끝 방향으로 보내요. 균형이 무너지지 않는 범위를 선택해요.',
        '좌우를 비교할 때 같은 발 위치와 동작 범위를 기준으로 삼아요. 몸통이 크게 흔들리거나 지지발이 뜨지 않도록 가벼운 무게부터 연습해요.'
      ], "앞발 전체에 체중을 싣고 올라와 보세요."],
      [/핵스쿼트|hacksquat/, [
        '등받이에 몸통을 안정시킨 상태에서 무릎과 고관절을 굽혔다 펴는 동작이에요. 발 전체로 발판을 밀고, 골반이 들리기 전까지 편안한 범위를 사용해요.',
        '발 위치를 먼저 정하고 모든 반복에서 같은 위치를 유지해요. 무게를 급하게 내리거나 바닥에서 튕기는 대신 내려가는 구간을 제어해요.'
      ], "등받이에 몸을 대고 발 전체로 밀어보세요."],
      [/스쿼트|squat/, [
        '발바닥의 압력을 유지하며 고관절과 무릎을 같이 움직이는 것이 목표예요. 뒤꿈치·엄지·새끼발가락 쪽을 바닥에 두고 내려가요. 올라올 때 발 전체로 바닥을 밀어요.',
        '내려가기 전 배와 옆구리에 적당히 힘을 주어 몸통을 지지해요. 무릎은 발끝 방향으로 움직이고, 발 압력이 유지되는 깊이까지 제어해서 앉아요.'
      ], "발바닥이 들리지 않는 깊이까지만 앉아보세요."],
      [/힙[쓰스]러스트|힙브리[지쥐]|글루트브리지|hipthrust|glutebridge/, [
        '엉덩이로 고관절을 펴는 동작이에요. 발 전체로 지지면을 누르며 골반을 들어 올리고, 끝에서 허리를 더 젖히지 않아요.',
        '갈비뼈와 골반의 위치를 유지하면서 엉덩이 힘으로 올라와요. 내려갈 때도 골반을 제어하고 발 위치는 매 반복 일정하게 유지해요.'
      ], "엉덩이로 올라오고 허리는 더 젖히지 마세요."],
      [/루마니안|로마니안|스티프.*데드|romaniandead|stiffleg|^rdl$/, [
        '햄스트링과 엉덩이로 고관절을 접었다 펴는 연습이에요. 무릎은 살짝 굽히고 엉덩이를 뒤로 보내며 중량을 다리 가까이 유지해요. 허리 대신 고관절에서 움직여요.',
        '내려가는 깊이보다 뒤쪽 허벅지의 긴장과 몸통의 안정이 기준이에요. 중량이 몸에서 멀어지거나 허리가 둥글게 변하는 구간 전에서 멈춰요.'
      ], "무게를 다리 가까이 두고 엉덩이를 뒤로 보내보세요."],
      [/데드리프트|deadlift|^데드$/, [
        '바닥에서 힘을 전달하는 것이 목표예요. 발 전체를 디디고 중량을 몸 가까이에 둔 채 몸통을 지지해요. 바닥을 밀며 고관절과 무릎을 함께 펴요.',
        '준비 자세에서 중량을 당기기 전에 몸통에 힘을 만들고 바의 위치를 확인해요. 허리를 먼저 들거나 끝에서 과하게 젖히지 않도록 움직임을 제어해요.'
      ], "중량을 몸 가까이 두고 발로 바닥을 밀어보세요."],
      [/스트레이트암풀다운|암풀다운|straightarmpulldown/, [
        '등 근육으로 위팔을 몸통 쪽으로 움직이는 동작이에요. 팔꿈치 각도를 거의 일정하게 유지하고 갈비뼈가 크게 들리지 않게 손잡이를 내려요.',
        '팔꿈치를 굽혀 중량을 끌어오는 대신 어깨 관절에서 움직여요. 돌아가는 구간에도 등과 몸통을 제어할 수 있는 범위를 사용해요.'
      ], "팔꿈치 각도를 유지하며 위팔을 내려보세요."],
      [/풀업|친업|pullup|chinup/, [
        '등과 팔의 힘으로 몸을 끌어올리는 동작이에요. 몸통의 흔들림을 줄이고 팔꿈치를 몸통 방향으로 당겨요. 내려올 때는 편안한 범위에서 움직임을 제어해요.',
        '반동 없이 반복할 수 있도록 보조 강도나 반복 수를 조절해요. 턱만 앞으로 내밀기보다 몸 전체가 자연스럽게 올라오는지 확인해요.'
      ], "반동보다 팔꿈치를 옆구리 쪽으로 당겨보세요."],
      [/[랫렛]풀|풀다운|pulldown/, [
        '등 근육으로 위팔을 아래 방향으로 당기는 것이 목표예요. 허벅지를 패드에 안정시키고 팔꿈치를 옆구리 쪽으로 보내요. 몸통을 크게 젖혀 무게를 끌어내리지 않아요.',
        '손으로 바를 끌어내리는 느낌보다 팔꿈치가 아래로 이동하는 경로를 느껴보세요. 돌아갈 때는 팔과 어깨가 자연스럽게 움직이도록 무게를 천천히 제어해요.'
      ], "손보다 팔꿈치를 아래로 보낸다고 생각해 보세요."],
      [/업라이트로우|uprightrow/, [
        '어깨 주변 근육으로 팔을 들어 올리는 동작이에요. 손목을 편하게 유지하고 어깨에 불편함이 없는 범위에서 팔꿈치를 들어요. 몸통 반동으로 높이를 늘리지 않아요.'
      ], "어깨가 편한 높이까지만 팔꿈치를 올려보세요."],
      [/로우|^(?:[a-z]*row(?:machine)?|rowingmachine)$/, [
        '등으로 위팔을 몸통 뒤쪽으로 당기는 동작이에요. 몸통을 안정시키고 팔꿈치를 뒤로 보내며, 돌아갈 때 견갑골과 팔이 자연스럽게 움직이도록 제어해요.',
        '손잡이를 당길 때 상체를 크게 뒤로 젖히지 않아도 되는 무게를 선택해요. 팔꿈치 경로와 몸통 위치가 마지막 반복까지 유지되는지 확인해요.'
      ], "상체는 흔들지 말고 팔꿈치를 뒤로 보내보세요."],
      [/페이스풀|facepull/, [
        '어깨 뒤쪽과 등 위쪽을 사용하는 동작이에요. 손잡이를 얼굴 쪽으로 당기며 팔꿈치를 편안하게 벌려요. 갈비뼈를 크게 들거나 허리를 젖혀 반동을 만들지 않아요.'
      ], "허리를 젖히지 않고 손잡이를 얼굴 쪽으로 당겨보세요."],
      [/리버스(?:펙덱|플라이)|reverse(?:fly|pecdeck)/, [
        '어깨 뒤쪽으로 팔을 벌리는 동작이에요. 팔꿈치 각도를 편하게 유지하고 몸통을 고정한 채 팔을 옆으로 벌려요. 어깨를 으쓱하거나 몸을 흔들지 않아도 되는 범위를 써요.'
      ], "몸을 흔들지 않도록 팔을 옆으로 벌려보세요."],
      [/레터럴|래터럴|사이드레이즈|사레레|lateralraise/, [
        '어깨 측면으로 팔을 들어 올리는 연습이에요. 팔꿈치를 편하게 굽혀 옆으로 들어 올리고, 몸통이 흔들리거나 어깨가 크게 으쓱하지 않는 범위에서 내려와요.',
        '덤벨을 높이 올리는 것보다 어깨 측면이 부하를 제어하는 것이 기준이에요. 팔을 약간 앞쪽으로 들어 편안한 경로를 찾고 반동 없이 반복해요.'
      ], "어깨를 으쓱하지 않고 팔을 옆으로 들어보세요."],
      [/숄더프레스|오버헤드프레스|밀리터리프레스|아놀드프레스|(?:shoulder|overhead|military|arnold)press|^ohp$/, [
        '어깨와 팔로 중량을 위쪽으로 밀어내는 동작이에요. 갈비뼈와 골반을 안정시키고 손목과 팔꿈치가 중량을 지지하는 위치를 찾아요. 허리를 크게 젖히며 밀지 않아요.',
        '밀어 올릴 때 어깨뼈가 자연스럽게 움직일 수 있게 해요. 허리가 과하게 꺾이거나 손목이 불편하지 않은 범위에서 같은 궤적으로 반복해요.'
      ], "허리를 꺾지 않고 편안한 경로로 밀어보세요."],
      [/벤치프레스|^벤치$|benchpress|벤치밀기/, [
        '가슴과 팔로 중량을 밀어내는 동작이에요. 발과 등으로 지지점을 만들고 손목이 팔꿈치 위에서 중량을 받는 위치를 찾아요. 가슴에 내리는 경로를 일정하게 유지해요.',
        '내려올 때 팔꿈치가 어깨선에서 과하게 벌어지지 않는 편안한 경로를 찾고 반동 없이 밀어요. 엉덩이가 벤치에서 들리지 않게 지지점을 유지해요.'
      ], "발과 등을 안정시키고 같은 위치로 내리며 반복해 보세요."],
      [/체스트프레스|chestpress/, [
        '가슴과 팔로 손잡이를 밀어내는 동작이에요. 좌석 높이를 맞추고 발·등으로 지지한 상태에서 손목과 팔꿈치가 편안한 경로로 움직이게 해요.',
        '손잡이를 되돌릴 때 어깨가 과하게 뒤로 밀리지 않는 범위를 선택해요. 몸통을 앞으로 밀어 반동을 만들기보다 가슴과 팔의 힘으로 반복해요.'
      ], "등을 등받이에 두고 손잡이를 밀어보세요."],
      [/푸[쉬시]업|pushup|pressup/, [
        '몸통을 지지하면서 가슴과 팔로 바닥을 미는 동작이에요. 머리부터 골반까지 편안하게 연결하고 팔꿈치를 굽혀 내려와요. 허리가 먼저 처지지 않는 높이를 선택해요.',
        '손바닥 전체로 지지면을 밀고 올라올 때도 골반이 몸통과 함께 움직이게 해요. 어려우면 손을 높은 지지대에 두고 같은 동작을 연습해요.'
      ], "손바닥으로 바닥을 밀면서 몸통도 함께 올려보세요."],
      [/펙덱|체스트플라이|덤벨플라이|케이블플라이|(?:chest|dumbbell|cable)fly/, [
        '가슴 근육으로 위팔을 몸 앞쪽으로 모으는 동작이에요. 팔꿈치 각도를 대체로 유지하며 팔을 모으고, 어깨가 편안한 범위까지만 벌려요.',
        '무게를 모을 때 손목보다 위팔의 움직임에 집중해요. 돌아올 때 팔이 뒤로 끌려가지 않도록 속도와 가동범위를 조절해요.'
      ], "팔꿈치 각도를 유지하고 위팔을 모아보세요."],
      [/딥스|^dips?$/, [
        '가슴과 삼두로 몸을 밀어올리는 동작이에요. 어깨가 불편하지 않은 범위에서 팔꿈치를 굽히고 몸통의 흔들림을 줄여요. 깊이를 억지로 늘리지 않아요.'
      ], "어깨가 편한 깊이에서 몸을 밀어올려 보세요."],
      [/푸[쉬시]다운|삼두|트라이셉스|pushdown|triceps/, [
        '삼두로 팔꿈치를 펴는 동작이에요. 위팔 위치를 편안하게 유지하고 팔꿈치를 펴며 손잡이를 움직여요. 몸통이나 어깨로 중량을 누르지 않아요.',
        '팔꿈치를 다시 굽힐 때도 중량을 제어해요. 손목에 과하게 힘을 주거나 몸을 앞으로 숙이지 않고 같은 궤적을 유지해요.'
      ], "위팔은 그대로 두고 팔꿈치만 펴보세요."],
      [/이두|바이셉스|컬|curl/, [
        '이두로 팔꿈치를 굽히는 동작이에요. 위팔과 몸통을 안정시키고 손목을 편안하게 유지해요. 마지막 반복에서 몸을 뒤로 젖혀 들어 올리지 않아요.',
        '중량을 올리는 구간만큼 내리는 구간도 제어해요. 팔꿈치 위치가 크게 이동하지 않아도 완성할 수 있는 무게를 선택해요.'
      ], "몸통을 흔들지 말고 팔꿈치를 굽혀보세요."],
      [/데드버그|deadbug/, [
        '팔과 다리가 움직일 때 몸통의 위치를 유지하는 코어 연습이에요. 숨을 길게 내쉬며 갈비뼈와 골반을 안정시키고 허리가 크게 뜨지 않는 범위에서 팔다리를 뻗어요.',
        '팔다리를 멀리 뻗는 것보다 호흡과 몸통 조절이 우선이에요. 허리가 움직이기 시작하면 범위를 줄이고 좌우를 같은 속도로 연습해요.'
      ], "허리가 크게 뜨기 전까지만 팔다리를 뻗어보세요."],
      [/사이드플랭크|sideplank/, [
        '몸통이 옆으로 무너지지 않도록 지지하는 코어 연습이에요. 팔꿈치와 어깨의 위치를 맞추고 골반을 몸통과 연결해요. 호흡이 끊기지 않는 난도를 선택해요.'
      ], "골반이 처지지 않을 만큼만 버텨보세요."],
      [/플랭크|plank/, [
        '몸통이 과하게 꺾이지 않도록 버티는 연습이에요. 팔과 발로 지지면을 밀고 갈비뼈와 골반의 위치를 유지해요. 자세와 호흡을 유지할 수 있는 시간만 진행해요.',
        '시간을 길게 버티는 것보다 몸통의 안정이 기준이에요. 골반이 처지거나 숨을 쉬기 어려우면 시간을 줄이고 다시 자세를 잡아요.'
      ], "숨을 편하게 쉬면서 몸통을 안정시켜 보세요."],
      [/레그레이즈|legraise/, [
        '다리를 움직이면서 골반과 몸통을 제어하는 연습이에요. 허리가 과하게 뜨지 않는 범위에서 다리를 움직이고, 필요하면 무릎을 굽혀 범위를 줄여요.'
      ], "허리가 뜨기 전까지만 다리를 내려보세요."],
      [/크런치|crunch/, [
        '복부로 갈비뼈와 골반 사이를 가까이 하는 동작이에요. 숨을 내쉬며 몸통을 부드럽게 굽히고, 목을 손으로 당기지 않도록 해요.'
      ], "목을 당기지 말고 숨을 내쉬며 상체를 말아보세요."],
      [/팔로프|pallof/, [
        '케이블이 몸을 회전시키려는 힘에 저항하는 코어 운동이에요. 발을 안정시키고 갈비뼈와 골반을 정면에 둔 채 손잡이를 밀어요. 몸통이 돌아가지 않는 범위를 선택해요.'
      ], "손잡이를 밀 때 몸통이 돌아가지 않게 버텨보세요."],
      [/트레드밀|런닝머신|러닝머신|걷기|treadmill/, [
        '안정적인 보행 리듬이 목표예요. 자연스럽게 발을 디딜 수 있는 속도에서 시작하고, 손잡이에 체중을 기대지 않아도 되는 범위로 속도와 경사를 조절해요.'
      ], "손잡이에 기대지 않아도 편하게 걸을 속도를 찾아보세요."],
      [/사이클|실내자전거|바이크|cycle|bike/, [
        '페달을 일정하게 돌리며 유산소 운동을 하는 것이 목표예요. 안장 높이를 편안하게 맞추고 골반이 좌우로 크게 흔들리지 않는 저항과 속도를 선택해요.'
      ], "골반이 흔들리지 않는 속도로 페달을 돌려보세요."]
    ];

    const GENERAL_WORKOUT_POINTS = [
      '운동 강도는 무게만으로 판단하지 않아요. 같은 종목을 비교할 때 반복 수, 동작 범위, 세트 사이 휴식이 비슷했는지 함께 살펴봐요.',
      '본 세트에서 몸통을 안정시키려면 가벼운 준비 세트에서 숨을 쉬면서 배와 옆구리에 힘을 주는 연습부터 해요. 힘을 준 상태에서도 불필요한 긴장은 줄여요.',
      '발이나 좌석처럼 몸을 지지하는 부분이 먼저 안정돼야 힘을 전달하기 쉬워요. 첫 준비 세트에서 지지점이 마지막 반복까지 유지되는지 확인해요.',
      '가동범위를 늘릴 때는 무게보다 움직임을 제어할 수 있는지를 먼저 확인해요. 반동이나 불편함 없이 반복 가능한 범위를 기준으로 삼아요.',
      '내리는 구간도 운동이에요. 중량을 떨어뜨리듯 놓지 말고 근육이 부하를 제어하는 속도로 되돌아와요. 속도를 유지하기 어렵다면 무게를 조절해요.',
      '마지막 반복에서 자세가 처음과 크게 달라진다면 무게나 반복 수를 조절해요. 모든 세트를 억지로 끝내기보다 안정적인 반복을 기록하는 것이 중요해요.',
      '같은 종목이라도 기구가 바뀌면 저항과 움직임이 다를 수 있어요. 무게 숫자를 그대로 따라가지 말고 가벼운 세트에서 궤적과 기구 설정을 확인해요.',
      '세트 사이 휴식은 다음 세트의 수행을 준비하는 시간이에요. 호흡과 시작 자세를 안정시킬 수 있도록 충분히 쉬고, 다음 세트에서도 비슷한 기준으로 반복해요.',
      '무게를 늘리는 것 외에도 같은 무게에서 더 안정적인 반복을 만드는 것이 발전이에요. 다음 운동 전 직전 일지의 반복 수와 수행 범위를 돌아봐요.',
      '운동의 목적에 맞는 움직임을 만드는 것이 우선이에요. 힘들다고 다른 관절이나 몸통으로 반동을 만들기보다 조절할 수 있는 무게와 범위를 사용해요.',
      '컨디션이 평소와 다르면 일지에 계획된 무게를 무조건 맞출 필요는 없어요. 준비 세트로 지금의 움직임과 부담을 확인한 뒤 강도를 조절해요.',
      '양쪽을 따로 쓰는 운동에서는 반복 수뿐 아니라 범위와 리듬도 비교해요. 한쪽 움직임이 불편하다고 억지로 동일한 범위를 만들지 않아요.',
      '운동을 촬영했다면 가장 처음과 마지막 반복에서 지지점과 몸통 위치를 비교해요. 한 번에 여러 가지를 바꾸기보다 확인할 기준 하나를 정해요.',
      '지난 운동일지는 다음 세트의 출발점이에요. 직전 무게와 반복 수를 확인하고, 같은 기구와 자세로 수행했는지 먼저 비교해요.',
      '준비 운동은 본 운동의 움직임을 미리 연습하는 시간이에요. 가벼운 중량으로 동작 범위와 호흡을 확인하고 여유 있게 강도를 올려요.',
      '운동 중 날카로운 통증이나 어지러움이 느껴지면 해당 동작을 중단해요. 예정된 반복을 끝내는 것보다 안전하게 운동을 마치는 것이 우선이에요.',
      '전체 운동량은 세트 수와 반복 수를 함께 봐야 해요. 직전과 비슷한 조건에서 수행을 비교하고, 한 번에 여러 조건을 크게 바꾸지 않아요.',
      '운동할 때 힘을 주는 부분과 움직이는 부분을 구분해요. 몸통이나 발로 안정적인 지지를 만들고, 목표 관절은 편안한 범위에서 움직여요.',
      '운동 기록은 잘한 날만 남기는 것이 아니에요. 사용한 기구, 실제 반복 수와 체감 난도를 남기면 다음 운동의 적절한 출발점을 찾기 쉬워요.',
      '운동 강도를 높일 때는 최근 기록이 안정적이었는지 먼저 살펴봐요. 반복의 질이 유지되는 조건에서 한 가지씩 조절해요.',
      '쉬는 날에는 다음 운동에서 확인할 자세 기준 하나를 정해요. 예정된 운동이 없다면 무리해서 추가하기보다 회복과 다음 일정 준비에 집중해요.',
      '기구를 설정할 때 손잡이와 좌석 위치가 편안한지 가볍게 움직여 확인해요. 다음 운동에서도 같은 조건으로 비교할 수 있게 설정을 기록해요.',
      '반복마다 시작 위치가 다르면 수행을 비교하기 어려워요. 가벼운 세트에서 출발점과 끝점을 정하고, 몸의 편안한 범위 안에서 반복해요.',
      '운동 직후의 피로감만으로 운동의 질을 판단하지 않아요. 실제 수행한 반복, 자세 조절과 다음 운동에서의 회복 상태를 함께 돌아봐요.',
      '근육은 관절을 중심으로 힘을 전달해요. 중량이 몸에서 멀어지면 관절에 필요한 힘이 달라질 수 있으니 손잡이나 바의 경로를 일정하게 유지해요.',
      '외부 저항의 방향은 기구에 따라 달라요. 중력이나 기구가 당기는 방향을 살펴보고 그 힘을 제어하는 구간에 집중해요.',
      '힘을 낼 때 몸통을 지지하는 근육도 함께 작동해요. 가벼운 세트에서 숨을 편하게 이어가며 몸통과 팔다리가 협응하는지 살펴봐요.',
      '동작의 시작과 끝에서 관절을 억지로 밀어 붙일 필요는 없어요. 부하를 제어할 수 있는 범위에서 자연스럽게 방향을 바꿔요.',
      '여러 관절을 함께 쓰는 동작은 각 관절의 움직임이 서로 연결돼요. 모든 관절을 억지로 고정하기보다 종목에 맞는 자연스러운 움직임을 유지해요.',
      '근육이 늘어나면서 힘을 내는 구간과 짧아지면서 힘을 내는 구간을 구분해요. 두 방향 모두 의도한 속도로 움직이는지 확인해요.',
      '몸의 균형을 잡는 능력도 운동 수행의 일부예요. 첫 반복 전에 발이나 좌석의 지지를 확인하고 불안정한 상태에서 무게를 급히 움직이지 않아요.',
      '반복 중 호흡은 동작에 맞춰 조절해요. 가벼운 강도부터 호흡과 움직임의 리듬을 맞추고 필요 이상으로 숨을 오래 참지 않아요.'
    ];

    function getDailyCoachReplies(date = getTodayKST()) {
      const elapsedDays = Math.max(0, daysBetween('2026-11-24', date));
      const mixReplies = (workoutReplies, habitReplies, offset) => {
        const workoutStart = elapsedDays * 5 + offset;
        const habitStart = elapsedDays * 7 + offset;
        return [
          habitReplies[habitStart % habitReplies.length],
          workoutReplies[workoutStart % workoutReplies.length],
          habitReplies[(habitStart + 1) % habitReplies.length],
          workoutReplies[(workoutStart + 1) % workoutReplies.length]
        ];
      };
      return [
        ...mixReplies(COACH_QUICK_REPLIES, COACH_DAILY_HABIT_REPLIES, 0),
        ...mixReplies(COACH_FEEDBACK_EXAMPLES, COACH_DAILY_HABIT_FEEDBACK, 4)
      ];
    }

    function isSelfDirectedMemberTip(note) {
      return Boolean(note && !/다음\s*(?:수업|PT|상담)|수업\s*(?:때|에서\s*같이)|코치(?:에게|와|님께)|트레이너(?:에게|와|님께)|질문해|물어봐|물어보|알려\s*주|보여\s*(?:줘|주세요|주고)|확인\s*받|점검\s*받|상담\s*때|상의해|말해\s*(?:줘|주세요|봐)|같이\s*볼게|함께\s*볼게|살펴볼게|확인해\s*(?:줄게|드릴게)|봐\s*드릴|공유해\s*(?:줘|주세요)|남겨\s*주세요|답변해|답장해|요청해/i.test(note));
    }

    function getDailyWorkoutPoint(dateStr, record = {}, insights = {}) {
      const selected = Date.parse(String(dateStr || getTodayKST()) + 'T00:00:00Z');
      const date = Number.isFinite(selected) ? selected : Date.parse(getTodayKST() + 'T00:00:00Z');
      const dayIndex = Math.floor(date / 86400000);
      const day = WORKOUT_POINT_WEEKDAYS[new Date(date).getUTCDay()];
      const choose = (items, offset = 0) => items[((dayIndex + offset) % items.length + items.length) % items.length];
      const selectedDate = new Date(date).toISOString().slice(0,10);
      // Historical dates retain their old display. New dates only use the
      // server's reviewed, permanently archived topic for that exact day.
      const freshEdition = selectedDate >= '2026-12-30';
      const published = insights?.scheduleAsOf === selectedDate ? insights.dailyCoaching : null;
      const dailyFocus = freshEdition
        ? (published?.date === selectedDate && typeof published.title === 'string' && typeof published.body === 'string' &&
           published.title.trim() && published.body.trim() && isSelfDirectedMemberTip(published.body)
          ? published.body.trim() : '')
        : choose(GENERAL_WORKOUT_POINTS);
      // The card is a short coaching message, not a lecture. Keep the
      // editorial title internal, and don't append automated copy to real cues.
      const withDailyFocus = (note, coachAuthored = false) => !dailyFocus || (freshEdition && coachAuthored) ? note
        : freshEdition ? dailyFocus + ' ' + note
        : note + ' 오늘의 자동 체크: ' + dailyFocus;
      const history = insights?.scheduleAsOf === selectedDate && Array.isArray(insights.exerciseLibrary)
        ? insights.exerciseLibrary : [];
      const nameKey = name => String(name || '').normalize('NFKC').toLowerCase().replace(/[\s_\-()[\]]/g, '');
      const guidanceFor = name => WORKOUT_GUIDANCE.find(([pattern]) => pattern.test(nameKey(name)));
      const routines = (Array.isArray(record?.routines) ? record.routines : []).filter(r => r && String(r.name || '').trim());
      // Pending homework is the member's next task. Prefer explicit diary cues
      // over automatic technique guidance regardless of the routine's position.
      const homeworkComplete = r => {
        const total = Math.max(1, Number(r.sets) || r.completedSets?.length || 3);
        return Array.isArray(r.completedSets) && r.completedSets.length >= total && r.completedSets.slice(0,total).every(Boolean);
      };
      const ordered = [...routines.filter(r => r.routineType === 'homework' && !homeworkComplete(r)),
        ...routines.filter(r => r.routineType !== 'homework'),
        ...routines.filter(r => r.routineType === 'homework' && homeworkComplete(r))];
      const manual = ordered.filter(r => String(r.note || '').trim());
      const point = (note, homeTopic, kind) => ({ day, note, homeNote: note, homeTopic, kind });
      if (manual.length) {
        const r = choose(manual);
        return point(String(r.name).trim() + ' · ' + String(r.note).trim(),
          r.routineType === 'homework' ? '일지 핵심 큐잉' : '코치 핵심 큐잉', 'manual');
      }
      // Historical notes are date-scoped, from this member's past PT only, and
      // matched using explicit aliases rather than fuzzy or substring matching.
      if (history.length) {
        for (const r of ordered) {
          const key = memberVideoExerciseKey(r.name);
          if (!key) continue;
          const prior = history.filter(h => memberVideoExerciseKey(h?.name) === key)
            .map(h => h.lastPtCue).filter(c => c && /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.date < selectedDate && String(c.note || '').trim())
            .sort((a,b) => b.date.localeCompare(a.date))[0];
          if (prior) return point(withDailyFocus(String(r.name).trim() + ' · 지난 ' + prior.date.slice(5).replace('-', '/') + ' PT: ' + String(prior.note).trim(), true), '지난 PT 핵심 큐잉', 'history');
        }
      }
      if (freshEdition && !dailyFocus) return point('오늘의 새로운 운동 가이드를 준비 중이에요.', '운동 포인트', 'pending');
      const matched = [];
      const seen = new Set();
      for (const r of ordered) {
        const key = nameKey(r.name);
        if (seen.has(key)) continue;
        seen.add(key);
        const entry = guidanceFor(r.name);
        if (entry) matched.push({r, tips:entry[1], shortCue:entry[2]});
      }
      if (matched.length) {
        const {r,tips,shortCue} = choose(matched);
        // Separate day cycles for exercise and cue selection prevent a fixed
        // multi-exercise set from always receiving the same single cue.
        const variant = ((Math.floor(dayIndex / matched.length) % tips.length) + tips.length) % tips.length;
        return point(withDailyFocus(freshEdition ? String(r.name).trim() + ' 할 때는 ' + shortCue : String(r.name).trim() + ': ' + tips[variant]), '운동 포인트 · 자동 가이드', 'exercise');
      }
      // On an empty day review a prior logged PT or completed personal session,
      // never an unfinished assignment, a future row or a different member.
      // This is a review, not an assertion that the member trained today.
      if (!routines.length && history.length) {
        const recent = history.flatMap(h => {
          if (!String(h?.name || '').trim()) return [];
          const entry = guidanceFor(h.name);
          if (!entry) return [];
          const refs = [h.lastPtRecord, h.lastHomeworkRecord].filter(ref => {
            if (!ref || !/^\d{4}-\d{2}-\d{2}$/.test(ref.date) || ref.date >= selectedDate) return false;
            const age = dayIndex - Math.floor(Date.parse(ref.date + 'T00:00:00Z') / 86400000);
            return age >= 1 && age <= 30 && (ref.type === 'pt' || (ref.type === 'homework' && Number(ref.completed) > 0));
          }).sort((a,b) => b.date.localeCompare(a.date));
          return refs.length ? [{name:String(h.name).trim(), date:refs[0].date, tips:entry[1], shortCue:entry[2]}] : [];
        }).sort((a,b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
        if (recent.length) {
          const latest = recent[0].date;
          const review = choose(recent.filter(r => r.date === latest));
          return point(withDailyFocus(freshEdition ? review.name + ' 다시 할 때는 ' + review.shortCue : '지난 ' + review.date.slice(5).replace('-', '/') + ' 기록 복습 · ' + review.name + ': ' + choose(review.tips)),
            '최근 운동 복습 · 자동 가이드', 'exercise');
        }
      }
      const note = dailyFocus;
      // Only a genuinely empty diary can alternate with existing lifestyle tips.
      // Never substitute a diet tip or an unrelated exercise for a logged routine.
      if (!freshEdition && !routines.length && dayIndex % 2 === 0) {
        const habit = MEMBER_HOME_HABIT_TIPS[((Math.floor(dayIndex / 2) % MEMBER_HOME_HABIT_TIPS.length) + MEMBER_HOME_HABIT_TIPS.length) % MEMBER_HOME_HABIT_TIPS.length];
        if (isSelfDirectedMemberTip(habit)) return { day, note, homeNote: habit, homeTopic: '생활 습관 팁 · 자동 가이드', kind: 'habit' };
      }
      return point(note, '운동 포인트 · 공통 가이드', 'general');
    }

    // Preserve explicitly saved coach feedback independently of the automatic tips.
    function getMemberManualCoachNote() {
      return String(state.record.headerMessage || '').trim() ||
        String(state.record.feedback?.workout || '').trim();
    }

    // Meal photos: high-detail JPEG with bounded encoded upload size.
    function compressImageFile(file) {
      return new Promise((resolve, reject) => {
        const source = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const encodeAt = (maxW, quality) => {
            const scale = Math.min(1, maxW / Math.max(img.width, img.height));
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/jpeg', quality);
          };
          try {
            const limit = 320000;
            for (const [size, quality] of [[1600, 0.85], [1600, 0.78], [1280, 0.8], [1280, 0.7], [1000, 0.75], [800, 0.65], [640, 0.55], [480, 0.45]]) {
              const out = encodeAt(size, quality);
              if (out.startsWith('data:image/jpeg;base64,') && out.length <= limit) {
                resolve(out);
                return;
              }
            }
            reject(new Error('사진의 용량을 줄이지 못했어요'));
          } catch (error) {
            reject(error);
          } finally {
            URL.revokeObjectURL(source);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(source);
          reject(new Error('사진을 읽지 못했어요'));
        };
        img.src = source;
      });
    }

    function compressAndWatermarkPhoto(file, memberName) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxW = 900;
            const scale = img.width > maxW ? maxW / img.width : 1;
            const w = Math.round(img.width * scale);
            const h = Math.round(img.height * scale);
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);

            // Timestamp watermark bar at bottom
            const barH = Math.max(44, Math.round(h * 0.085));
            ctx.fillStyle = 'rgba(11, 19, 43, 0.72)';
            ctx.fillRect(0, h - barH, w, barH);
            ctx.fillStyle = '#5EEAD4';
            ctx.font = `800 ${Math.max(13, Math.round(barH * 0.36))}px "Pretendard Variable", Pretendard, sans-serif`;
            ctx.fillText('FIT-CONNECT VERIFIED', 16, h - Math.round(barH * 0.34));
            ctx.fillStyle = '#FFFFFF';
            ctx.font = `700 ${Math.max(13, Math.round(barH * 0.34))}px "Pretendard Variable", Pretendard, sans-serif`;
            const stamp = `${memberName} · ${getTodayKST()} ${nowTimeHHMM()}`;
            const tw = ctx.measureText(stamp).width;
            ctx.fillText(stamp, Math.max(16, w - tw - 16), h - Math.round(barH * 0.34));

            resolve(canvas.toDataURL('image/jpeg', 0.74));
          };
          img.onerror = reject;
          img.src = reader.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    // Web Audio API Beep for Timer End
    function playTimerBeep() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        [0, 0.22, 0.44].forEach(offset => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, ctx.currentTime + offset);
          gain.gain.setValueAtTime(0.16, ctx.currentTime + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.16);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + offset);
          osc.stop(ctx.currentTime + offset + 0.17);
        });
      } catch {}
    }

    function playTempoTone(freq, dur) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(0.14, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + dur + 0.02);
      } catch {}
    }

    function computeTodayVolumeFun() {
      const rs = state.record.routines || [];
      let totalKg = 0;
      rs.forEach(r => {
        const isPt = r.routineType !== 'homework';
        if (Array.isArray(r.setDetails) && r.setDetails.length) {
          r.setDetails.forEach((sd, idx) => {
            const isDone = isPt || (Array.isArray(r.completedSets) ? Boolean(r.completedSets[idx]) : false);
            if (isDone) totalKg += (Number(sd.weight) || 0) * (Number(sd.reps) || 10);
          });
        } else {
          const w = Number(r.weight) || 0;
          const reps = Number(r.reps) || 10;
          const totalSets = Math.max(1, Number(r.sets) || 1);
          const doneSets = isPt ? totalSets : (Array.isArray(r.completedSets) ? r.completedSets.filter(Boolean).length : 0);
          if (w > 0 && doneSets > 0) totalKg += w * reps * doneSets;
        }
      });
      totalKg = Math.round(totalKg);
      let analogy = '맨몸 · 코어 집중 데이 🔥';
      if (totalKg >= 3500) analogy = `코끼리 ${(totalKg / 4000).toFixed(1)}마리 🐘`;
      else if (totalKg >= 1200) analogy = `소형차(아반떼) ${(totalKg / 1300).toFixed(1)}대 🚗`;
      else if (totalKg >= 400) analogy = `성인 남성 ${Math.max(1, Math.round(totalKg / 70))}명 🏋️`;
      else if (totalKg >= 100) analogy = `쌀 20kg ${Math.max(1, Math.round(totalKg / 20))}포대 🌾`;
      else if (totalKg > 0) analogy = `생수 2L ${Math.max(1, Math.round(totalKg / 2))}병 💧`;
      return { totalKg, analogy };
    }

    // --- URL Params ---
    const urlParams = new URLSearchParams(window.location.search);
    const link = window.fitMemberLink;
    delete window.fitMemberLink;
    let paramName = link?.name ?? (urlParams.get('name') || urlParams.get('member') || '').trim();
    let paramToken = link?.token ?? (urlParams.get('token') || '').trim();
    if (!paramToken && paramName) {
      try {
        const tab = JSON.parse(sessionStorage.getItem('fit_tab_member_access_v1') || 'null');
        if (tab?.name === paramName && typeof tab.token === 'string') paramToken = tab.token;
      } catch {}
    }
    // A home-screen shortcut may launch "/" with just the app's saved identity.
    if (!paramToken) {
      try {
        const last = JSON.parse(localStorage.getItem('fit_last_member_access_v1') || 'null');
        if (last && typeof last.name === 'string' && typeof last.token === 'string' &&
            (!paramName || paramName === last.name)) {
          paramName = last.name;
          paramToken = last.token;
        }
      } catch {}
    }
    const requestedDay = urlParams.get('date') || '';
    const parsedDay = new Date(requestedDay + 'T00:00:00Z');
    const paramDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) &&
      Number.isFinite(parsedDay.getTime()) && parsedDay.toISOString().slice(0, 10) === requestedDay
      ? requestedDay : getTodayKST();
    const isLiveOrigin = window.location.protocol.startsWith('http') && !window.location.hostname.includes('localhost') && !window.location.hostname.includes('127.0.0.1');

    // --- App State ---
    const state = {
      isLive: false,
      loading: false,
      dayReadError: null,
      appMode: 'member', // 'member' | 'coach'
      memberTab: 'report', // 'report' | 'lesson' | 'diet' | 'body' | 'feedback'
      lessonView: 'today', // auto | pt | personal | library
      lessonSearch: '',
      exerciseLibrary: {},
      lessonLibraryLimit: 15,
      coachTab: 'coaching', // 'coaching' | 'members'
      coachOverviewDate: '',
      coachOverviewStatus: '',
      coachNativeOverview: false,
      coachFilter: 'pending', // 'pending' | 'today' | 'dormant' | 'all'
      coachSearch: '',
      memberName: paramName || '김윤지',
      token: paramToken,
      session: '',
      trainerPassword: '',
      selectedDate: paramDate,
      weekDays: buildWeekDays(paramDate),
      fabOpen: false,
      activeColumnIdx: 0,
      targetKcal: 2100,

      // Custom Timer State
      timer: {
        remaining: 0,
        total: 60,
        running: false,
        interval: null,
        setsDone: 0,
        soundOn: true,
        vibrateOn: true,
        autoStartOnCheck: true,
        customMin: 1,
        customSec: 0
      },

      // Plate Calculator State
      plateCalc: {
        targetWeight: 60,
        barWeight: 20
      },

      // Body Asset Value State (Fat Loss & Muscle Gain)
      bodyValue: {
        fatLostKg: 0,
        muscleGainedKg: 0
      },

      // Member feedback reaction (local persisted per member+date)
      feedbackReaction: '',

      record: {
        headerMessage: '',
        routines: [],
        reflection: { good: '', bad: '' },
        diet: {
          breakfast: { desc: '그릭요거트 · 삶은계란 2개 · 사과', cal: '480', carb: '45', prot: '28', fat: '12', photos: [] },
          lunch: { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
          dinner: { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
          snack: { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
          water: 1000
        },
        feedback: { workout: '', diet: '', time: '' },
        memos: [
          { id: 'm1', from: 'trainer', text: '지난 수업일지 정리해 올렸어요. 오늘 개인 루틴 체크 후 특이사항이 있으면 남겨주세요.', time: '14:10' }
        ],
        dailyCheckin: { workout: '', diet: '', mood: '' }
      },

      insights: {
        careSummary: { workoutDays: 2, dietDays: 3, feedbackDays: 2 },
        weekly: { current: { days: 2, sets: 16, exercises: 6 }, previous: { days: 2, sets: 14, exercises: 5 }, improvements: [] },
        progress: []
      },

      workoutDays: [shiftDateStr(paramDate, -2), shiftDateStr(paramDate, -1)],

      columns: [
        {
          id: 'c1',
          category: '트레이닝',
          title: '개인 운동 20분, 핵심 루틴 잡는 법',
          summary: '시간이 부족한 날엔 유산소보다 대근육 1종목의 정확한 자극이 우선입니다.',
          content: [
            '수업 외 개인 운동 시 루틴이 길어지면 집중력이 떨어져 자세가 무너지기 쉽습니다.',
            '지난 수업 메인 종목 1가지(워킹세트 3~4세트)와 코어 안정화 동작 1가지만 정해진 템포로 마치고 가셔도 근신경 유지에 충분합니다.'
          ],
          author: '명진 트레이너',
          published_at: paramDate
        },
        {
          id: 'c2',
          category: '영양 · 회복',
          title: '외식·과식 다음 날, 굶지 말고 이렇게 조절하세요',
          summary: '갑작스러운 단식은 체수분 손실과 근손실만 유발하고 반동 폭식으로 이어집니다.',
          content: [
            '염분과 탄수화물 섭취가 많았던 다음 날 체중 증가는 대부분 체지방이 아닌 수분 정체입니다.',
            '끼니를 거르기보다 평소보다 수분을 500ml 이상 늘려 나트륨 배출을 돕고, 점심·저녁은 순수 단백질과 채소 비중을 높여 24시간 내에 밸런스를 되돌리는 편이 훨씬 효율적입니다.'
          ],
          author: '명진 트레이너',
          published_at: paramDate
        },
        {
          id: 'c3',
          category: '컨디션 관리',
          title: '증량보다 중요한 건 관절 정렬과 피로도 체크입니다',
          summary: '컨디션이 떨어진 상태에서 무리한 중량 증가는 보상 작용과 부상 위험을 높입니다.',
          content: [
            '수면 부족이나 근육통이 남은 날엔 중량을 10~15% 낮추고 가동범위와 호흡 컨트롤에 집중하는 디로딩(Deloading)이 필요합니다.',
            '수업 전 뻐근하거나 불편한 부위가 있다면 메모에 먼저 남겨주세요. 당일 워밍업과 강도를 바로 조정해 드리겠습니다.'
          ],
          author: '명진 트레이너',
          published_at: paramDate
        }
      ],

      directVideos: [],
      memberVideoView: { part: 'all', videoLimit: 10 },
      trainerOverview: []
    };

    // Load local preferences (timer prefs, reaction, water fallback)
    function loadLocalMemberExtras() {
      try {
        const tp = localStorage.getItem('fit_timer_prefs_v2');
        if (tp) {
          const parsed = JSON.parse(tp);
          if (typeof parsed.customMin === 'number') state.timer.customMin = parsed.customMin;
          if (typeof parsed.customSec === 'number') state.timer.customSec = parsed.customSec;
          if (typeof parsed.soundOn === 'boolean') state.timer.soundOn = parsed.soundOn;
          if (typeof parsed.vibrateOn === 'boolean') state.timer.vibrateOn = parsed.vibrateOn;
          if (typeof parsed.autoStartOnCheck === 'boolean') state.timer.autoStartOnCheck = parsed.autoStartOnCheck;
        }
        const rk = `fit_react_${state.memberName}_${state.selectedDate}`;
        state.feedbackReaction = localStorage.getItem(rk) || '';
        const wk = `fit_water_${state.memberName}_${state.selectedDate}`;
        const wv = localStorage.getItem(wk);
        if (wv !== null && !Number(state.record.diet.water)) {
          state.record.diet.water = Number(wv) || 0;
        }
        const libRaw = localStorage.getItem(`fit_ex_lib_v2_${state.memberName}`);
        if (libRaw) state.exerciseLibrary = JSON.parse(libRaw) || {};
        const bvRaw = localStorage.getItem(`fit_bodyval_${state.memberName}`);
        if (bvRaw) {
          const bv = JSON.parse(bvRaw);
          state.bodyValue.fatLostKg = Number(bv.fatLostKg) || 0;
          state.bodyValue.muscleGainedKg = Number(bv.muscleGainedKg) || 0;
        }
      } catch {}
    }

    function saveTimerPrefsLocal() {
      try {
        localStorage.setItem('fit_timer_prefs_v2', JSON.stringify({
          customMin: state.timer.customMin,
          customSec: state.timer.customSec,
          soundOn: state.timer.soundOn,
          vibrateOn: state.timer.vibrateOn,
          autoStartOnCheck: state.timer.autoStartOnCheck
        }));
      } catch {}
    }

    // --- API Helpers ---
    const MEMBER_SESSION_STORAGE_KEY = 'fit_member_session_v1';
    let sessionExchange;
    async function memberAccess(member, date, { rejectedSession = '', includeDaily = false } = {}) {
      const token = state.token;
      if (!token || state.appMode !== 'member' || member !== state.memberName) throw Error('회원 전용 링크가 필요해요');
      if (state.session && state.session !== rejectedSession) return { session: state.session };
      if (sessionExchange?.member === member && sessionExchange.token === token) return sessionExchange.promise;
      const exchange = { member, token };
      exchange.promise = (async () => {
        let tokenHash;
        let cached;
        try {
          const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
          tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
          cached = JSON.parse(sessionStorage.getItem(MEMBER_SESSION_STORAGE_KEY) || 'null');
        } catch {}
        const canRestore = tokenHash && cached?.member === member && cached.tokenHash === tokenHash &&
          typeof cached.session === 'string' && cached.session !== rejectedSession && cached.exp > Date.now();
        const res = canRestore ? cached : await requestRecords({
          action: 'memberSession', member, date, token, ...(includeDaily ? { includeDaily: true } : {})
        });
        if ((!canRestore && res?.status !== 'success') || !res.session) throw Error('회원 인증을 확인하지 못했어요');
        if (state.appMode === 'member' && state.memberName === member && state.token === token) {
          state.session = res.session;
          if (!canRestore && tokenHash && Number.isFinite(res.exp) && res.exp > Date.now()) {
            try {
              sessionStorage.setItem(MEMBER_SESSION_STORAGE_KEY, JSON.stringify({
                member, tokenHash, session: res.session, exp: res.exp
              }));
            } catch {}
          }
        }
        return {
          session: res.session,
          ...(Object.hasOwn(res, 'daily') && !canRestore ? { daily: res.daily, legacyDaily: res.legacyDaily, date } : {})
        };
      })().finally(() => { if (sessionExchange === exchange) sessionExchange = null; });
      sessionExchange = exchange;
      return exchange.promise;
    }

    async function memberSession(member, date, rejectedSession = '') {
      const access = await memberAccess(member, date, { rejectedSession });
      return access.session;
    }

    async function postRecords(payload) {
      const session = payload?.session;
      try {
        return await requestRecords(payload);
      } catch (err) {
        if (err?.status !== 403 || err.code !== 'session_invalid' || !session ||
            payload.password !== undefined || payload.member !== state.memberName ||
            state.appMode !== 'member' || !state.token) throw err;
        const renewed = await memberSession(payload.member, payload.date, session);
        return requestRecords({ ...payload, session: renewed });
      }
    }

    async function requestRecords(payload) {
      if (payload?.password === 'coach-cookie') {
        payload = { ...payload };
        delete payload.password;
        // Coach requests use only the server-issued cookie. A stale member
        // token/session must not accidentally downgrade them to member access.
        delete payload.token;
        delete payload.session;
      }
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutMs = (payload?.action === 'directVideoBegin' || payload?.action === 'directVideoFinish' || payload?.action === 'memberSession' || payload?.action === 'coachVisionSuggest' || (payload?.action === 'dietSave' && Object.values(payload.diet || {}).some(meal => meal?.photos?.length))) ? 25000 : payload?.action === 'directVideoPlay' ? 6500 : 12000;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
      try {
        let res;
        const initial = window.fitInitialDayRequest;
        if (initial && payload.action === 'memberSession') {
          delete window.fitInitialDayRequest;
          if (payload.includeDaily === true && payload.member === initial.payload.member &&
              payload.date === initial.payload.date && payload.token === initial.payload.token) {
            res = await initial.response;
          }
        }
        res ||= await fetch('/api/records', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          ...(ctrl ? { signal: ctrl.signal } : {})
        });
        if (!res.ok) {
          let errCode = '';
          try {
            const rawTxt = await res.text();
            try {
              const j = JSON.parse(rawTxt);
              errCode = j?.code || j?.error || j?.message || rawTxt.slice(0, 80);
            } catch {
              errCode = rawTxt.slice(0, 80);
            }
          } catch {}
          const e = new Error('records_' + res.status + (errCode ? ' (' + errCode + ')' : ''));
          e.status = res.status;
          e.code = errCode;
          throw e;
        }
        const result = await res.json();
        if (result?.status === 'error' || result?.status === 'denied') {
          const err = new Error(result.message || result.code || '서버 요청을 완료하지 못했어요');
          err.status = result.status === 'denied' ? 403 : res.status;
          err.code = result.code;
          throw err;
        }
        return result;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function postAppsScript(payload) {
      if (payload?.password === 'coach-cookie') {
        payload = { ...payload };
        delete payload.password;
        // Coach requests use only the server-issued cookie. A stale member
        // token/session must not accidentally downgrade them to member access.
        delete payload.token;
        delete payload.session;
      }
      const res = await fetch('/api/apps-script', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw Object.assign(new Error('apps_script_' + res.status),{status:res.status});
      return res.json();
    }

    function extractPhotoSources(meal) {
      const values=Array.isArray(meal?.photos)&&meal.photos.length?meal.photos:[meal?.photo];
      return values.map(raw=>typeof raw==='string'?raw:raw?.url||raw?.src||raw?.data||'').filter(Boolean).slice(0,4);
    }
    function extractPhotoSrc(meal) {
      if (!meal || typeof meal !== 'object') return '';
      const raw = (Array.isArray(meal.photos) && meal.photos[0]) || meal.photo || '';
      if (typeof raw === 'string') return raw;
      if (raw && typeof raw === 'object') return raw.url || raw.src || raw.data || '';
      return '';
    }

    function mergeDietRecords(primaryDiet, secondaryDiet, deletedPhotoMeals = []) {
      const p = (primaryDiet && typeof primaryDiet === 'object') ? primaryDiet : {};
      const s = (secondaryDiet && typeof secondaryDiet === 'object') ? secondaryDiet : {};
      const out = { ...s, ...p };
      ['breakfast', 'lunch', 'dinner', 'snack'].forEach(k => {
        const pm = p[k] || {};
        const sm = s[k] || {};
        const pPhoto = extractPhotoSrc(pm);
        const sPhoto = extractPhotoSrc(sm);
        // Supabase is the canonical store for meal edits. Apps Script may
        // still contain the previous revision, so merge it only as a fallback.
        // This also covers manual descriptions and calories (not just foods).
        const mergedMeal = { ...pm, ...sm };
        if (Array.isArray(sm.foods)) mergedMeal.foods = sm.foods;
        if (sPhoto || pPhoto) mergedMeal.photos = extractPhotoSources(sPhoto ? sm : pm);
        if (deletedPhotoMeals.includes(k)) {
          mergedMeal.photos = [];
          mergedMeal.photo = '';
        }
        if (Object.keys(mergedMeal).length) out[k] = mergedMeal;
      });
      out.water = Number(p.water ?? s.water) || 0;
      return out;
    }

    function unwrapDailyRecord(res) {
      if (!res || typeof res !== 'object') return {};
      if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) return res.data;
      if (res.record && typeof res.record === 'object' && !Array.isArray(res.record)) return res.record;
      return res;
    }

    function getPtSchedule(record) {
      if (record?.ptScheduled === undefined) return null;
      return {
        ptScheduled: Boolean(record.ptScheduled),
        ptTime: record.ptScheduled ? String(record.ptTime || '').trim() : ''
      };
    }

    function formatPtDate(date) {
      const [, month, day] = date.split('-');
      return `${Number(month)}월 ${Number(day)}일`;
    }

    async function readAppsDailyRecord(payload) {
      const result = await postAppsScript({ ...payload, action: 'read' });
      if (!result || ['error', 'denied'].includes(result.status)) throw Error('기록 조회 실패');
      return unwrapDailyRecord(result);
    }

    async function saveCoachPtSchedule(member, date, schedule, auth) {
      const payload = { member, date, ...auth };
      const saved = await postAppsScript({ ...payload, action: 'patchData', patch: schedule }).catch(() => null);
      const matches = async () => {
        const stored = getPtSchedule(await readAppsDailyRecord(payload));
        return stored?.ptScheduled === schedule.ptScheduled && stored.ptTime === schedule.ptTime;
      };
      if (saved?.status === 'success' && await matches()) return;
      // Older Apps Script versions may only accept PT fields in the merged data envelope.
      await writeAppsRecord({ data: schedule }, member, date, auth);
      if (!await matches()) throw Error('저장된 수업 일정을 확인하지 못했어요');
    }

    function makeUuidV4() {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      });
    }

    function normalizeVideoMime(file) {
      const t = String(file?.type || '').toLowerCase();
      if (t === 'video/x-m4v') return 'video/mp4';
      if (t === 'video/mp4' || t === 'video/webm' || t === 'video/quicktime' || t === 'image/jpeg' || t === 'image/png' || t === 'image/webp') return t;
      const n = String(file?.name || '').toLowerCase();
      if (n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'image/jpeg';
      if (n.endsWith('.png')) return 'image/png';
      if (n.endsWith('.webp')) return 'image/webp';
      if (n.endsWith('.mov')) return 'video/quicktime';
      if (n.endsWith('.webm')) return 'video/webm';
      if (/\.(mp4|m4v)$/.test(n)) return 'video/mp4';
      return '';
    }

    function dataUrlToFile(dataUrl, filename) {
      const parts = String(dataUrl || '').split(',');
      const mimeMatch = (parts[0] || '').match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const bin = atob(parts[1] || '');
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new File([arr], filename || 'diet-photo.jpg', { type: mime });
    }

    function renderDirectOrImg(src, alt, memberName, cls) {
      const s = String(src || '').trim();
      if (!s) return '';
      if (s.startsWith('direct:')) {
        return `<img loading="lazy" decoding="async" data-directimg="${escapeHtml(s)}" data-directmember="${escapeHtml(memberName || state.memberName)}" alt="${escapeHtml(alt || '사진')}" class="${cls} bg-[#F4F6F9]" />`;
      }
      return `<img loading="lazy" decoding="async" src="${escapeHtml(s)}" alt="${escapeHtml(alt || '사진')}" class="${cls}" />`;
    }

    let directImageObserver;
    const observedDirectImages = new Map();
    function hydrateDirectImages(memberOverride) {
      if (typeof IntersectionObserver === 'function') {
        directImageObserver ||= new IntersectionObserver(entries => {
          for (const { target, isIntersecting } of entries) {
            if (!isIntersecting) continue;
            directImageObserver.unobserve(target);
            const load = observedDirectImages.get(target);
            observedDirectImages.delete(target);
            if (target.isConnected) load?.();
          }
        }, { rootMargin: '300px' });
        for (const img of observedDirectImages.keys()) {
          if (img.isConnected) continue;
          directImageObserver.unobserve(img);
          observedDirectImages.delete(img);
        }
      }
      document.querySelectorAll('img[data-directimg]').forEach(img => {
        if (img.dataset.hydrated === '1') return;
        img.dataset.hydrated = '1';
        const dvid = img.dataset.directimg;
        const mName = memberOverride || img.dataset.directmember || state.memberName;
        if (!dvid) return;
        const { appMode, token, trainerPassword, selectedDate } = state;
        const load = () => {
          if (state.appMode !== appMode || (appMode === 'coach' ? state.trainerPassword !== trainerPassword
            : state.token !== token || state.memberName !== mName)) return;
          resolvePlayableVideoUrl(dvid, appMode === 'coach' && trainerPassword ? { password: trainerPassword } : null,
            mName, selectedDate).then(url => {
            if (url && img.isConnected) img.src = url;
          }).catch(() => { delete img.dataset.hydrated; });
        };
        if (!directImageObserver) load();
        else {
          observedDirectImages.set(img, load);
          directImageObserver.observe(img);
        }
      });
    }

    function xhrVideoTransfer(url, body, headers, onProgress, method = 'PUT') {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url, true);
        Object.entries(headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        if (xhr.upload && typeof onProgress === 'function') {
          xhr.upload.onprogress = e => {
            if (e.lengthComputable && e.total > 0) {
              onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)), e.loaded, e.total);
            }
          };
        }
        xhr.onload = () => resolve({
          ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status,
          location: method === 'POST' ? xhr.getResponseHeader('Location') : null,
          offset: method !== 'PUT' ? xhr.getResponseHeader('Upload-Offset') : null,
          text: xhr.responseText
        });
        xhr.onerror = () => reject(new Error('네트워크 연결이 불안정합니다'));
        xhr.ontimeout = () => reject(new Error('업로드 시간이 초과되었습니다'));
        xhr.timeout = method === 'HEAD' ? 10000 : 180000;
        xhr.send(body);
      });
    }

    function videoSizeLabel(bytes) {
      return (bytes / 1_000_000).toFixed(1) + 'MB';
    }

    const VIDEO_COMPRESSION_TARGET_BYTES = 50_000_000;
    const MAX_VIDEO_UPLOAD_BYTES = 100_000_000;
    let recentUploadRate;
    function lastUploadRate() {
      return recentUploadRate && performance.now() - recentUploadRate.at < 180_000 ? recentUploadRate.rate : 0;
    }

    function videoRemuxBudget(file, preserveQuality) {
      return preserveQuality ? Math.min(12000, Math.max(5000, Math.ceil(file.size / 4000000) * 1000)) : 1800;
    }

    function videoPreparationBudget(file, preserveQuality) {
      // The capture watchdog must allow the lossless fast-start conversion
      // to finish, including a small margin for promise settlement.
      return preserveQuality ? videoRemuxBudget(file, true) + 1000 : file.size <= VIDEO_COMPRESSION_TARGET_BYTES ? 3000 : 10000;
    }

    async function prepareDirectVideo(file, report, timing, signal, preserveQuality = false) {
      // Try a fast, lossless MP4 container conversion even on browsers without
      // WebCodecs and for small QuickTime clips. Never destroy the source.
      const mime = normalizeVideoMime(file);
      if ((mime === 'video/quicktime' || mime === 'video/mp4') && !signal?.aborted) {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal?.addEventListener('abort', cancel, { once: true });
        let timer;
        try {
          const timeout = new Promise(resolve => { timer = setTimeout(() => {
            controller.abort(); resolve(file);
          }, videoRemuxBudget(file, preserveQuality)); });
          report('영상 호환성 확인 중', 0);
          const converted = await Promise.race([timeout, import('/fit-video-encode.mjs?v=5')
            .then(({ remuxCompatibleMov }) => remuxCompatibleMov(file, controller.signal, percent => {
              if (!controller.signal.aborted) report('MP4 호환 변환 중', Math.min(99, percent));
            })).catch(() => file)]);
          if (converted !== file) { timing.optimization = 'compatible-mp4'; if (preserveQuality || converted.size <= VIDEO_COMPRESSION_TARGET_BYTES) return converted; file = converted; }
        } finally {
          clearTimeout(timer); signal?.removeEventListener('abort', cancel);
        }
      }
      if (preserveQuality) { timing.optimization ||= 'capture-original'; return file; }
      if (file.size < 12_000_000 || !normalizeVideoMime(file).startsWith('video/')) return file;
      const original = reason => {
        timing.optimization = reason;
        return file;
      };
      if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return original('browser');

      if (signal?.aborted) return original('cancelled');
      const rate = lastUploadRate();
      const started = performance.now();
      const controller = new AbortController();
      // Use at most 75% of the estimated transfer savings for compression.
      const budgetFor = estimatedBytes => file.size <= VIDEO_COMPRESSION_TARGET_BYTES
        ? Math.min(2500, rate ? (file.size - estimatedBytes) * 750 / rate : 2500) : 9000;
      const initialBudget = budgetFor(0);
      if (initialBudget < 1500) return original('savings');
      let timer;
      let stop;
      const deadline = new Promise(resolve => {
        stop = reason => {
          resolve(original(reason));
          controller.abort();
        };
        timer = setTimeout(() => stop('timeout'), initialBudget);
      });
      const cancel = () => stop('cancelled');
      signal?.addEventListener('abort', cancel, { once: true });
      const onEstimate = estimatedBytes => {
        if (controller.signal.aborted) return;
        clearTimeout(timer);
        const remaining = budgetFor(estimatedBytes) - (performance.now() - started);
        if (remaining < 1500) stop('savings');
        else timer = setTimeout(() => stop('timeout'), remaining);
      };
      try {
        const preparation = import('/fit-video-encode.mjs?v=5').then(({ compressIfWorthwhile }) => {
          controller.signal.throwIfAborted();
          return compressIfWorthwhile(file, controller.signal, percent => {
            if (!controller.signal.aborted) report('고화질 압축 중', Math.min(99, percent));
          }, rate, { onEstimate, onFallback: reason => {
            if (!controller.signal.aborted) timing.optimization = reason;
          } });
        });
        return await Promise.race([preparation, deadline]);
      } catch {
        return original('error');
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
      }
    }

    async function uploadDirectVideoFile(file, memberName, memberToken, questionText, onProgress, upload = {}) {
      if (!file?.size) throw new Error('비어 있지 않은 영상 파일을 선택해 주세요');
      upload.date ||= state.selectedDate;
      const attemptStarted = performance.now();
      if (!normalizeVideoMime(file)) throw new Error('MP4, MOV 또는 WebM 영상을 선택해 주세요');
      const password = state.trainerPassword;
      if (!password && !memberToken) throw new Error('회원 전용 토큰이 필요해요');
      const authPromise = password ? Promise.resolve({ password })
        : memberName === state.memberName && memberToken === state.token
          ? memberSession(memberName, upload.date).then(session => ({ session }))
          : Promise.resolve({ token: memberToken });
      const timing = upload.timing ||= {};
      const report = upload.onStage || (() => {});
      if (file.size > 6 * 1024 * 1024) void import('/fit-video-transfer.mjs?v=4').catch(() => {});
      const preparation = upload.file || (upload.restored && upload.id && upload.preserveQuality ? file : upload.prepared ? upload.prepared.then(result => {
        timing.optimization = result.optimization;
        return result.file;
      }) : prepareDirectVideo(file, report, timing, undefined, upload.preserveQuality));
      report(upload.preserveQuality ? '영상 준비 중 · 원본 화질 및 인증 확인' : '영상 준비 중 · 압축 및 인증 확인', 0);
      let prepTimer;
      const boundedPreparation = Promise.race([Promise.resolve(preparation), new Promise(resolve => {
        prepTimer = setTimeout(() => { timing.optimization = 'deadline'; resolve(file); }, videoPreparationBudget(file, upload.preserveQuality));
      })]).finally(() => clearTimeout(prepTimer));
      const [auth, prepared] = await Promise.all([authPromise, boundedPreparation]);
      if (prepared.size > MAX_VIDEO_UPLOAD_BYTES) {
        throw new Error('영상은 100MB까지 올릴 수 있어요. 영상을 짧게 잘라 다시 선택해 주세요.');
      }
      upload.file = prepared;
      const sendFile = upload.file;
      timing.originalBytes = file.size;
      timing.sentBytes = sendFile.size;
      const mime = normalizeVideoMime(sendFile);
      upload.id ||= makeUuidV4();
      await upload.onPrepared?.();
      const payload = {
        member: memberName, date: upload.date, id: upload.id, ...auth
      };
      if (upload.r2Completion && upload.r2Multipart.expires < Date.now()) {
        upload.r2Completion = null;
        upload.transferred = false;
      }
      if (!upload.transferred) {
        report('전송 준비 중', 0);
        let begin;
        try {
          begin = await postRecords({
            ...payload, action: 'directVideoBegin',
            name: (String(upload.displayName || '').trim() || file.name || 'workout-video.mp4').slice(0, 150),
            question: String(questionText || '').slice(0, 1000), mime, size: sendFile.size,
            multipartV2: !upload.r2Multipart || upload.r2Multipart.expires < Date.now()
          });
        } catch (err) {
          if (err?.code === 'video_size_limit') {
            throw new Error('현재 저장소는 영상 50MB까지 지원해요. 영상을 짧게 잘라 다시 선택해 주세요.');
          }
          throw err;
        }
        if (begin?.status !== 'success') throw new Error('업로드 시작 실패');
        if (begin.alreadyReady) return 'direct:' + upload.id;
        if (!begin.url) throw new Error('업로드 주소를 받지 못했어요');
        const transferStart = performance.now();
        timing.prepare = transferStart - attemptStarted;
        report('영상 전송 중 · ' + videoSizeLabel(sendFile.size), 0);
        let sent = begin.alreadyTransferred === true;
        const canResume = sendFile.size > 6 * 1024 * 1024 && begin.uploadToken && begin.tusEndpoint && begin.objectName;
        if (!sent && begin.storage === 'r2' && sendFile.size > begin.partBytes) {
          const { sendR2Video } = await import('/fit-video-transfer.mjs?v=4');
          upload.r2Completion = await sendR2Video(sendFile, begin, upload, xhrVideoTransfer, onProgress, report);
          sent = true;
        } else if (!sent && !upload.usePut && canResume) {
          try {
            const { sendResumableVideo } = await import('/fit-video-transfer.mjs?v=4');
            sent = await sendResumableVideo(sendFile, mime, begin, upload, xhrVideoTransfer, onProgress, report);
          } catch (error) {
            // Once Storage has given us a resumable URL, retain it on failure.
            if (upload.tusUrl) throw error;
          }
        }
        if (!sent) {
          upload.usePut = true;
          const headers = { 'Content-Type': mime };
          if (begin.storage !== 'r2') headers['x-upsert'] = 'true';
          let result = await xhrVideoTransfer(begin.url, sendFile, headers, onProgress);
          if (begin.storage !== 'r2' && !result.ok && [400, 415].includes(result.status)) {
            const form = new FormData();
            form.append('cacheControl', '3600');
            form.append('', sendFile);
            result = await xhrVideoTransfer(begin.url, form, {}, onProgress);
          }
          if (!result.ok) throw new Error('영상 전송 실패 (' + result.status + ')');
        }
        timing.transfer = performance.now() - transferStart;
        if (sendFile.size >= 1_000_000 && timing.transfer >= 300) {
          recentUploadRate = { rate: sendFile.size * 1000 / timing.transfer, at: performance.now() };
        }
        upload.transferred = true;
      }
      report('전송 완료 · 영상 등록 중', 99);
      const finishStart = performance.now();
      const finish = await postRecords({ ...payload, action: 'directVideoFinish',
        ...(upload.r2Completion ? { multipart: upload.r2Completion } : {}) });
      if (finish?.status !== 'success') throw new Error('업로드 마무리 실패');
      timing.finish = performance.now() - finishStart;
      return 'direct:' + upload.id;
    }

    function applyCachedMemberData(dateStr) {
      try {
        const raw = localStorage.getItem(`fit_cache_v2_${state.memberName}_${dateStr}`);
        if (!raw) return false;
        const cached = JSON.parse(raw);
        if (cached.record) state.record = cached.record;
        if (cached.insights) state.insights = cached.insights;
        // Magazine articles are canonical server content, not date-scoped local mock/cache.
        // Old caches may contain demo columns stamped with the current date.
        if (!isLiveOrigin && Array.isArray(cached.columns) && cached.columns.length) state.columns = cached.columns;
        if (Array.isArray(cached.workoutDays)) state.workoutDays = cached.workoutDays;
        return true;
      } catch { return false; }
    }

    function getHiddenExerciseKeys(memberName) {
      try {
        const arr = JSON.parse(localStorage.getItem(`fit_ex_lib_hidden_${memberName}`) || '[]');
        return new Set(Array.isArray(arr) ? arr : []);
      } catch { return new Set(); }
    }

    function addHiddenExerciseKey(memberName, key) {
      try {
        const set = getHiddenExerciseKeys(memberName);
        set.add(key);
        localStorage.setItem(`fit_ex_lib_hidden_${memberName}`, JSON.stringify([...set]));
      } catch {}
    }

    function syncExerciseLibrary(dateStr) {
      const lib = { ...(state.exerciseLibrary || {}) };
      const hidden = getHiddenExerciseKeys(state.memberName);
      const norm = n => String(n || '').trim().toLowerCase().replace(/\s+/g, '');
      (state.record?.routines || []).forEach(r => {
        const name = String(r.name || '').trim();
        const key = norm(name);
        if (!key || hidden.has(key)) return;
        const prev = lib[key] || { name };
        const w = Number(r.weight) || 0;
        const maxSetW = Array.isArray(r.setDetails) && r.setDetails.length
          ? Math.max(...r.setDetails.map(sd => Number(sd.weight) || 0))
          : w;
        const bestW = Math.max(Number(prev.bestWeight) || 0, maxSetW);
        const latest = dateStr >= (prev.lastDate || '');
        lib[key] = {
          name,
          lastWeight: latest ? (maxSetW > 0 ? String(maxSetW) : '') : prev.lastWeight,
          lastReps: latest ? String(r.reps || '') : prev.lastReps,
          lastDate: dateStr >= (prev.lastDate || '') ? dateStr : prev.lastDate,
          bestWeight: bestW > 0 ? String(bestW) : '',
          note: String(r.note || '').trim() || prev.note || '',
          videoUrl: String(r.videoUrl || '').trim() || prev.videoUrl || '',
          videoId: String(r.videoId || r.demoKey || '').trim() || prev.videoId || ''
        };
      });
      const savedExercises = state.insights?.exerciseLibrary;
      if (Array.isArray(savedExercises)) {
        savedExercises.forEach(item => {
          const key = norm(item.name);
          if (!key || hidden.has(key)) return;
          const prev = lib[key] || {};
          const latest = item.lastDate >= (prev.lastDate || '') ? item : prev;
          lib[key] = {
            ...prev,
            ...latest,
            bestWeight: Math.max(Number(prev.bestWeight) || 0, Number(item.bestWeight) || 0) || '',
            note: latest.note || item.note || prev.note || '',
            videoId: latest.videoId || item.videoId || prev.videoId || '',
            videoUrl: latest.videoUrl || item.videoUrl || prev.videoUrl || ''
          };
        });
      } else (state.insights?.progress || []).forEach(p => {
        const name = String(p.name || '').trim();
        const key = norm(name);
        if (!key || hidden.has(key) || !Array.isArray(p.points) || !p.points.length) return;
        const latestPt = p.points[p.points.length - 1];
        const maxPtW = Math.max(...p.points.map(pt => Number(pt.weight) || 0));
        const prev = lib[key] || { name };
        lib[key] = {
          ...prev,
          name,
          lastWeight: latestPt.weight ? String(latestPt.weight) : (prev.lastWeight || ''),
          lastReps: latestPt.reps ? String(latestPt.reps) : (prev.lastReps || ''),
          lastDate: latestPt.date >= (prev.lastDate || '') ? latestPt.date : prev.lastDate,
          bestWeight: Math.max(Number(prev.bestWeight) || 0, maxPtW) > 0 ? String(Math.max(Number(prev.bestWeight) || 0, maxPtW)) : ''
        };
      });
      const currentNames = new Set((state.record?.routines || []).map(r => norm(r.name)).filter(Boolean));
      const progressNames = new Set((savedExercises || state.insights?.progress || []).map(p => norm(p.name)).filter(Boolean));
      Object.keys(lib).forEach(k => {
        if (lib[k]?.lastDate === dateStr && !currentNames.has(k) && !progressNames.has(k)) {
          delete lib[k];
        }
      });
      state.exerciseLibrary = lib;
      try { localStorage.setItem(`fit_ex_lib_v2_${state.memberName}`, JSON.stringify(lib)); } catch {}
    }

    function saveCachedMemberData(dateStr) {
      try {
        localStorage.setItem(`fit_cache_v2_${state.memberName}_${dateStr}`, JSON.stringify({
          record: state.record,
          insights: state.insights,
          columns: state.columns,
          workoutDays: state.workoutDays
        }));
      } catch {}
    }

    // --- Live Initialization (Parallel + Instant Cache) ---
    async function initLiveMemberData() {
      // Never show seeded demo magazine articles as newly published live content.
      if (isLiveOrigin) state.columns = [];
      // Restore coach workspace when the installed app is opened again.
      // Do not override an explicit member-only URL.
      if (isLiveOrigin && !paramToken) {
        let autoCoach=false;
        try { autoCoach=localStorage.getItem('fit_coach_auto_v1')==='1'; } catch {}
        if (autoCoach) {
          state.isLive=true;
          const restored=await enterCoachWithPassword('coach-cookie',true);
          if (restored) return;
        }
      }
      loadLocalMemberExtras();
      if (!isLiveOrigin || !state.memberName || !state.token) {
        // Do not show a fake member/demo record when the installed shortcut
        // has lost its member identity. Explain how to restore access.
        renderAll();
        if (isLiveOrigin && !state.token) {
          document.getElementById('main-content').innerHTML =
            '<section class="rounded-2xl bg-white p-6 space-y-3 text-center">' +
            '<h2 class="text-lg font-bold text-[#0F172A]">회원 연결이 필요해요</h2>' +
            '<p class="text-sm text-[#475569]">저장된 기록은 삭제되지 않았어요. 코치가 보내준 회원 전용 링크로 다시 접속해 주세요. 앱을 홈 화면에 추가할 때도 회원 전용 링크에서 추가해 주세요.</p>' +
            '<form id="fit-install-recovery-form" class="space-y-3"><label for="fit-install-link-input" class="block text-[13px] font-bold text-[#475569]">기존 회원 전용 링크 붙여넣기</label>' +
            '<input id="fit-install-link-input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="회원 전용 링크 전체" required class="w-full rounded-xl border p-3 text-[16px]"/>' +
            '<button type="submit" class="fit-install-primary">내 회원 화면 연결하기</button><p id="fit-install-recovery-status" role="status" class="text-[13px] text-[#475569]"></p></form>' +

            '</section>';
          bindFitInstallRecovery();
        }
        return;
      }
      applyCachedMemberData(state.selectedDate);
      state.mealReadVerified = false;
      state.isLive = true;
      // Cached data can render the shell, but must not be presented as a
      // verified meal after reload while the canonical server is loading.
      state.loading = true;
      renderAll();
      await loadMemberDateData(state.selectedDate);
      if (state.mealReadVerified) maybeShowPrivacyConsent();
    }

    function maybeShowPrivacyConsent() {
      try {
        if (localStorage.getItem('fit_connect_consent_v2')) return;
      } catch { return; }
      openModal('개인정보 수집 · 이용 안내', `
        <div class="space-y-4">
          <p class="text-[13px] text-[#4B5563] leading-relaxed">
            <strong>FIT-CONNECT (명진 트레이너의 운동노트)</strong>는 맞춤 운동·식단 피드백 제공을 위해 회원님이 입력하는 운동 기록, 식단, 컨디션 체크 정보를 안전하게 보관합니다.
          </p>
          <div class="p-3.5 rounded-2xl bg-[#F4F6F9] text-[12px] text-[#4B5563] space-y-1">
            <p>• 수집 항목: 운동 세트 기록, 식단·수분, 컨디션 체크</p>
            <p>• 이용 목적: PT 수업일지 및 1:1 코칭 피드백 제공</p>
          </div>
          <button type="button" id="btn-consent-ok" class="tap-scale w-full py-3.5 rounded-2xl hero-navy text-white text-[14px] font-bold">
            동의하고 리포트 시작하기
          </button>
        </div>
      `);
      document.getElementById('btn-consent-ok').addEventListener('click', () => {
        try { localStorage.setItem('fit_connect_consent_v2', '1'); } catch {}
        closeModal();
        showToast('환영합니다! 오늘 리포트를 확인해 보세요');
      });
    }

    let memberReadVersion = 0;
    let memberColumnsRequest;
    const memberInsightsRequests = new Map();
    let memberVideoVersion = 0;
    let memberVideoRequest;
    function loadMemberVideos(auth, token) {
      const version = memberVideoVersion;
      const cached = memberVideoRequest;
      if (cached?.member === auth.member && cached.token === token && cached.session === auth.session &&
          cached.version === version && Date.now() < cached.expires) return cached.promise;
      const request = { member: auth.member, token, session: auth.session, version, expires: Date.now() + 15000 };
      request.promise = postRecords({ ...auth, action: 'directVideoList', playbackHints: true }).then(result => {
        if (!Array.isArray(result?.videos)) throw Error('영상 목록 조회 실패');
        // Keep signed URLs separate from the video list and all persistent
        // member data. A stale response cannot prime another member/session.
        if (memberVideoRequest === request && memberVideoVersion === version &&
            state.appMode === 'member' && state.memberName === auth.member &&
            state.token === token && state.session === auth.session && auth.session) {
          primeMemberVideoGrants(result.playbackHints, result.videos, auth);
        }
        return result.videos;
      }).catch(error => {
        if (memberVideoRequest === request) memberVideoRequest = null;
        throw error;
      });
      memberVideoRequest = request;
      return request.promise;
    }

    async function loadMemberDateData(dateStr) {
      if (!state.isLive) return;
      const version = ++memberReadVersion;
      const member = state.memberName;
      const token = state.token;
      const stillCurrent = () => version === memberReadVersion && state.isLive &&
        state.appMode === 'member' && state.memberName === member && state.token === token && state.selectedDate === dateStr;
      const payload = { member, date: dateStr };
      async function readDay() {
        const access = await memberAccess(member, dateStr, { includeDaily: true });
        const daily = access.date === dateStr ? access.daily
          : await postRecords({ ...payload, action: 'read', session: access.session });
        if (!daily || typeof daily !== 'object' || Array.isArray(daily)) throw Error('잘못된 기록 응답');
        return { daily, legacyDaily: access.date === dateStr ? access.legacyDaily : undefined };
      }
      const readLegacy = () => postAppsScript({ ...payload, action: 'read', token });
      const reuseAccess = Boolean(state.session) && state.nativeDaily === false;
      const day = readDay().catch(async error => {
        const retryable = error?.name === 'AbortError' || error instanceof TypeError ||
          error?.status === 408 || error?.status === 429 || error?.status >= 500;
        if (!retryable || !stillCurrent()) throw error;
        await new Promise(resolve => setTimeout(resolve, 250));
        if (!stillCurrent()) throw error;
        return readDay();
      });
      const dbRead = day.then(result => result.daily);
      // Settle both paths together so a failed native read is handled once.
      const appRead = reuseAccess ? readLegacy() : day.then(result =>
        result.daily.nativeDaily ? result.daily : result.legacyDaily ?? readLegacy()
      );
      const [dailyRec, dailyAs] = await Promise.allSettled([dbRead, appRead]);
      if (!stillCurrent()) return;

      const recObj = dailyRec.status === 'fulfilled' ? unwrapDailyRecord(dailyRec.value) : null;
      const asObj = dailyAs.status === 'fulfilled' && !['error', 'denied'].includes(dailyAs.value?.status)
        ? unwrapDailyRecord(dailyAs.value) : null;
      if (recObj) state.nativeDaily = recObj.nativeDaily === true;
      state.mealReadVerified = Boolean(recObj);
      state.workoutReadVerified = Boolean(recObj && asObj);
      state.loading = false;
      if (!recObj) {
        const denied = [401, 403].includes(dailyRec.reason?.status);
        if (denied) {
          try {
            const tab = JSON.parse(sessionStorage.getItem('fit_tab_member_access_v1') || 'null');
            if (tab?.name === member && tab.token === token) sessionStorage.removeItem('fit_tab_member_access_v1');
          } catch {}
        }
        const cached = !denied && Boolean(state.session) && applyCachedMemberData(dateStr);
        if (!cached) {
          state.record = emptyDailyRecord();
          state.workoutDays = [];
          state.insights = null;
        }
        state.dayReadError = { denied, cached, linkExpired: dailyRec.reason?.code === 'link_expired' };
        renderAll();
        return;
      }
      state.dayReadError = null;
      try {
        localStorage.setItem('fit_last_member_access_v1', JSON.stringify({ name: member, token }));
      } catch {}
      const baseDaily = asObj && (asObj.routines || asObj.headerMessage || asObj.diet || asObj.memos) ? asObj : recObj;
      // Native PT entries must not disappear when the legacy mirror is empty or stale.
      const nativePt = Array.isArray(recObj.routines) ? recObj.routines.filter(r => r && r.routineType === 'pt') : [];
      const selectedRoutines = Array.isArray(baseDaily.routines) ? baseDaily.routines : [];
      const visibleRoutines = [...selectedRoutines];
      for (const routine of nativePt) {
        const index = visibleRoutines.findIndex(r => r && String(r.id) === String(routine.id));
        if (index < 0) visibleRoutines.push(routine);
        else visibleRoutines[index] = { ...visibleRoutines[index], ...routine };
      }
      const chosenDaily = {
        ...baseDaily,
        routines: visibleRoutines,
        ...(getPtSchedule(asObj) ?? getPtSchedule(recObj)),
        dailyCheckin: { ...baseDaily.dailyCheckin, ...recObj.dailyCheckin },
        diet: mergeDietRecords(asObj?.diet, recObj?.diet, recObj?.deletedPhotoMeals || []),
        mealFeedback: recObj.mealFeedback || {},
        mealReview: recObj.mealReview || {},
        ...(recObj.coachFeedbackStored ? { headerMessage: recObj.headerMessage, feedback: recObj.feedback } : {})
      };

      if (chosenDaily && typeof chosenDaily === 'object') {
        const d = chosenDaily;
        state.record = {
          headerMessage: d.headerMessage || '',
          mealFeedback: d.mealFeedback || {},
          mealReview: d.mealReview || {},
          routines: Array.isArray(d.routines) ? d.routines : [],
          reflection: d.reflection || { good: '', bad: '' },
          diet: {
            breakfast: d.diet?.breakfast || { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
            lunch: d.diet?.lunch || { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
            dinner: d.diet?.dinner || { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
            snack: d.diet?.snack || { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] },
            water: Number(d.diet?.water) || 0
          },
          feedback: d.feedback || { workout: '', diet: '', time: '' },
          memos: Array.isArray(d.memos) ? d.memos : [],
          dailyCheckin: d.dailyCheckin || { workout: '', diet: '', mood: '' },
          ptScheduled: Boolean(d.ptScheduled),
          ptTime: String(d.ptTime || '')
        };
      }
      if (asObj) restoreWorkoutSave();
      syncExerciseLibrary(dateStr);
      saveCachedMemberData(dateStr);
      loadLocalMemberExtras();
      renderAll();

      // Let the daily screen paint before optional dashboard requests start.
      const afterPaint = typeof requestAnimationFrame === 'function'
        ? callback => requestAnimationFrame(() => requestAnimationFrame(callback))
        : callback => setTimeout(callback, 0);
      afterPaint(async () => {
        if (!stillCurrent()) return;
        const auth = { ...payload, session: state.session };
        if (memberColumnsRequest?.member !== member || memberColumnsRequest.token !== token ||
            memberColumnsRequest.today !== getTodayKST() || Date.now() >= memberColumnsRequest.expires) {
          const columns = { member, token, today: getTodayKST(), expires: Date.now() + 60000 };
          columns.promise = postRecords({ ...auth, action: 'columnList', date: dateStr }).catch(error => {
            if (memberColumnsRequest === columns) memberColumnsRequest = null;
            throw error;
          });
          memberColumnsRequest = columns;
        }
        const columnsReady = memberColumnsRequest.promise.then(result => {
          if (!stillCurrent() || !Array.isArray(result?.columns)) return;
          state.columns = result.columns;
          // Refresh only the cards so an open modal or focused editor stays intact.
          const magazine = document.getElementById('home-magazine-list');
          if (magazine) {
            magazine.innerHTML = renderHomeMagazine();
            bindMagazineButtons(magazine);
          }
        });
        const videoVersion = memberVideoVersion;
        const insightsKey = JSON.stringify([member, token, dateStr]);
        let insights = memberInsightsRequests.get(insightsKey);
        if (!insights) {
          insights = postRecords({ ...auth, action: 'memberInsights' }).finally(() => {
            memberInsightsRequests.delete(insightsKey);
          });
          memberInsightsRequests.set(insightsKey, insights);
        }
        const workoutDays = insights.then(result => result?.workoutDays, () => undefined).then(days => {
          if (Array.isArray(days) || !stillCurrent()) return days;
          return postRecords({ ...auth, action: 'workoutHistory', month: dateStr.slice(0, 7) }).then(result => result.days);
        });
        const [ins, , days, videos] = await Promise.allSettled([
          insights,
          columnsReady,
          workoutDays,
          loadMemberVideos(auth, token)
        ]);
        if (!stillCurrent()) return;
        if (ins.value?.status === 'success') state.insights = ins.value;
        if (Array.isArray(days.value)) state.workoutDays = days.value;
        if (videoVersion === memberVideoVersion && Array.isArray(videos.value)) state.directVideos = videos.value;
        syncExerciseLibrary(dateStr);
        saveCachedMemberData(dateStr);
        if (!document.querySelector('input:focus, textarea:focus, select:focus') &&
            !document.getElementById('modal-backdrop')?.classList.contains('flex')) renderAll();
      });
    }

    function emptyDailyRecord() {
      return {
        headerMessage: '', routines: [], reflection: { good: '', bad: '' },
        diet: { water: 0 }, feedback: { workout: '', diet: '', time: '' }, memos: [],
        dailyCheckin: { workout: '', diet: '', mood: '' }, ptScheduled: false, ptTime: ''
      };
    }

    const videoPlayUrlCache = new Map();
    function primeMemberVideoGrants(hints, videos, auth) {
      if (!Array.isArray(hints)) return;
      const allowed = new Set(videos.map(video => video.id));
      for (const hint of hints.slice(0, 12)) {
        if (!allowed.has(hint?.id) || !String(hint.id).startsWith('direct:')) continue;
        let url;
        try { url = new URL(hint.url); } catch { continue; }
        if (url.origin !== location.origin || url.pathname !== '/api/media' ||
            !url.searchParams.get('grant') || url.username || url.password) continue;
        const previous = videoPlayUrlCache.get(hint.id);
        if (previous?.member === auth.member && previous.scope === 'member' &&
            previous.credential === auth.session && Date.now() - previous.ts < 240000) continue;
        if (previous?.objectUrl) URL.revokeObjectURL(previous.objectUrl);
        videoPlayUrlCache.set(hint.id, { member: auth.member, scope: 'member',
          credential: auth.session, date: auth.date, ts: Date.now(), promise: Promise.resolve(url.href) });
      }
    }
    let videoWarmTimer;
    function warmVideoButton(button) {
      if (!state.isLive || state.appMode !== 'member' || !state.session) return;
      const id = button?.dataset.gvidid || button?.dataset.dvid;
      if (!String(id || '').startsWith('direct:')) return;
      void resolvePlayableVideoUrl(id, { session: state.session }, state.memberName, state.selectedDate).catch(() => {});
    }
    function scheduleVideoWarm() {
      clearTimeout(videoWarmTimer);
      videoWarmTimer = setTimeout(warmVisibleVideoUrls, 100);
    }
    // A group opens without a render or scroll. Prepare visible URLs as soon
    // as the disclosure expands, including keyboard and touch navigation.
    document.addEventListener('toggle', event => {
      if (event.target?.matches?.('details[data-video-exercise]') && event.target.open) scheduleVideoWarm();
    }, true);
    // New cards can enter the viewport without a render on mobile.
    window.addEventListener('scroll', scheduleVideoWarm, { passive: true, capture: true });
    document.addEventListener('pointerdown', event => {
      warmVideoButton(event.target?.closest?.('.routine-guide-btn, .dv-play-btn'));
    }, { passive: true, capture: true });
    // Warm only authorization URLs, not video bytes, for the first visible clips.
    // Scope and date checks prevent work after navigation or switching members.
    function warmVisibleVideoUrls() {
      if (!state.isLive || state.appMode !== 'member' || !state.session || navigator.connection?.saveData) return;
      const { memberName, selectedDate, session, token } = state;
      const auth = { session };
      const buttons = [...document.querySelectorAll('.routine-guide-btn, .dv-play-btn')];
      const ids = [...new Set(buttons.filter(button => {
        const r = button.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom >= 0 && r.top <= window.innerHeight + 200;
      }).map(button => button.dataset.gvidid || button.dataset.dvid)
        .filter(id => String(id || '').startsWith('direct:')))].slice(0, 2);
      if (!ids.length) return;
      if (state.appMode !== 'member' || state.memberName !== memberName ||
          state.selectedDate !== selectedDate || state.token !== token) return;
      for (const id of ids) void resolvePlayableVideoUrl(id, auth, memberName, selectedDate).catch(() => {});
    }
    // A single bounded duplicate read can hide an intermittent network stall.
    // Only an actively opened direct video may trigger it; speculative warming
    // stays single-request. The first success wins without replacing its URL.
    function createVideoGrantRequest(request, hedgeMs = 2500) {
      let attempts = 0, pending = 0, done = false, timer, activeCheck;
      let accept, reject;
      const started = Date.now();
      const promise = new Promise((resolve, fail) => { accept = resolve; reject = fail; });
      const finish = (error, value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (error) reject(error); else accept(value);
      };
      const transient = error => !error?.status || error.status === 408 || error.status >= 500;
      const active = () => Boolean(activeCheck?.());
      function start() {
        if (done || attempts >= 2) return;
        attempts++; pending++;
        Promise.resolve().then(request).then(value => finish(null, value), error => {
          pending--;
          if (done) return;
          if (!transient(error)) { finish(error); return; }
          if (attempts === 1 && active()) { clearTimeout(timer); start(); return; }
          if (!pending) finish(error);
        });
      }
      function prioritize(check) {
        activeCheck = check;
        if (done || attempts !== 1 || !active()) return;
        clearTimeout(timer);
        timer = setTimeout(() => { if (active()) start(); }, Math.max(0, hedgeMs - (Date.now() - started)));
      }
      start();
      return { promise, prioritize };
    }
    function resolvePlayableVideoUrl(videoId, authOverride, memberOverride, date = state.selectedDate, forceRefresh = false, foregroundCheck) {
      if (!videoId) return Promise.resolve('');
      const member = memberOverride || state.memberName;
      const auth = authOverride || (state.appMode === 'coach' ? { password: state.trainerPassword }
        : state.session ? { session: state.session } : { token: state.token });
      const scope = auth.password ? 'coach' : 'member';
      const credential = auth.password || auth.session || auth.token;
      const direct = String(videoId).startsWith('direct:');
      const cached = videoPlayUrlCache.get(videoId);
      if (!forceRefresh && cached?.member === member && cached.scope === scope &&
          cached.credential === credential && (direct || cached.date === date) &&
          Date.now() - cached.ts < 240000) {
        if (foregroundCheck) cached.prioritize?.(foregroundCheck);
        return cached.promise;
      }
      const action = String(videoId).startsWith('direct:') ? { action: 'directVideoPlay', id: videoId }
        : { action: 'videoPlaybackUrl', fileId: videoId, videoId };
      const entry = { member, scope, credential, date, ts: Date.now() };
      const legacyAuth = auth.password ? auth : { token: state.token };
      const request = () => postRecords({ ...action, member, date, ...auth });
      const grant = direct ? createVideoGrantRequest(request) : { promise: request() };
      entry.prioritize = grant.prioritize;
      if (foregroundCheck) grant.prioritize?.(foregroundCheck);
      entry.promise = grant.promise.then(async result => {
        if (result?.status === 'not_migrated') {
          const legacy = await postAppsScript({ action: 'videoDownload', member, date, fileId: videoId, ...legacyAuth });
          if (legacy?.status === 'success' && legacy.base64) {
            const bytes = Uint8Array.from(atob(legacy.base64), byte => byte.charCodeAt(0));
            entry.objectUrl = URL.createObjectURL(new Blob([bytes], { type: legacy.mime || 'video/mp4' }));
            return entry.objectUrl;
          }
        }
        const url = result?.url || result?.playbackUrl || result?.data?.url;
        if (!url) throw Error('영상 주소를 받지 못했어요');
        return url;
      }).catch(error => {
        if (videoPlayUrlCache.get(videoId) === entry) videoPlayUrlCache.delete(videoId);
        throw error;
      });
      const previous = videoPlayUrlCache.get(videoId);
      if (previous?.objectUrl) URL.revokeObjectURL(previous.objectUrl);
      videoPlayUrlCache.set(videoId, entry);
      return entry.promise;
    }

    // --- Live Save Wrappers ---
    async function saveDailyCheckinLive(checkinObj) {
      if (!state.isLive) return;
      try {
        await postRecords({ action: 'dailyCheckin', member: state.memberName, date: state.selectedDate, session: state.session, checkin: { workout: checkinObj.workout, diet: checkinObj.diet, mood: checkinObj.mood } });
      } catch {
        showToast('체크인 저장 중 네트워크 오류가 발생했어요');
      }
    }

    async function writeAppsRecord(fields, member, date, auth) {
      const result = await postAppsScript({ member, date, ...auth, ...fields });
      if (result?.status !== 'success') throw Error(result?.message || result?.error || '기록 저장 실패');
    }

    function appsWriteAuth() {
      return state.appMode === 'coach' ? { password: state.trainerPassword } : { token: state.token };
    }

    async function savePatchLive(patch, member = state.memberName, date = state.selectedDate, baselineRoutineIds) {
      if (!state.isLive) {
        showToast('미리보기 모드라 저장되지 않았어요. 전용 링크로 접속해 주세요!');
        return false;
      }
      try {
        // Apps Script accepts routines in the data envelope and merges
        // submitted fields with the live record. patchData excludes routines.
        const fields = Object.hasOwn(patch, 'routines')
          ? { data: patch, ...(baselineRoutineIds ? { baselineRoutineIds } : {}) }
          : { action: 'patchData', patch };
        await writeAppsRecord(fields, member, date, appsWriteAuth());
        return true;
      } catch {
        showToast('저장을 확인하지 못했어요. 연결 확인 후 다시 시도해 주세요.');
        return false;
      }
    }

    // Serialized workout saves: capture the member/date at edit time. Rapid
    // taps are coalesced and no older request can finish AFTER the latest one.
    const workoutSaveJobs = new Map();
    function workoutSaveKey(member, date) { return JSON.stringify([member, date]); }
    function workoutDraftKey(key) { return 'fit_workout_draft_v1_' + key; }
    function combineWorkoutDrafts(earlier, later) {
      if (!earlier || !later) return later || earlier;
      if (earlier.routines || later.routines) {
        if (later.routines) return later;
        const routines = structuredClone(earlier.routines);
        applyWorkoutChanges(routines, later.changes);
        return { routines };
      }
      const changes = new Map();
      for (const change of [...earlier.changes, ...later.changes]) {
        changes.set(JSON.stringify([String(change.id), change.index]), change);
      }
      return { changes: [...changes.values()] };
    }

    function applyWorkoutChanges(routines, changes) {
      for (const { id, index, checked } of changes) {
        const routine = routines.find(item => String(item.id) === String(id));
        if (!routine || index >= Number(routine.sets)) continue;
        if (!Array.isArray(routine.completedSets)) routine.completedSets = [];
        routine.completedSets[index] = checked;
      }
    }

    function persistWorkoutDraft(job) {
      const key = workoutDraftKey(job.key);
      const draft = combineWorkoutDrafts(job.sending, job.pending);
      try {
        if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
        else sessionStorage.removeItem(key);
      } catch {}
    }

    function restoreWorkoutSave() {
      const member = state.memberName, date = state.selectedDate, key = workoutSaveKey(member, date);
      let job = workoutSaveJobs.get(key);
      if (!job) {
        let pending;
        try { pending = JSON.parse(sessionStorage.getItem(workoutDraftKey(key))); } catch {}
        if (!Array.isArray(pending?.changes) && !Array.isArray(pending?.routines)) return;
        if (Array.isArray(pending.changes)) {
          const personalIds = new Set(state.record.routines
            .filter(routine => routine.routineType === 'homework')
            .map(routine => String(routine.id)));
          pending.changes = pending.changes.filter(change => personalIds.has(String(change.id)));
          if (!pending.changes.length && !pending.routines) {
            try { sessionStorage.removeItem(workoutDraftKey(key)); } catch {}
            return;
          }
        }
        job = { member, date, key, auth: appsWriteAuth(), pending, status: 'queued' };
        workoutSaveJobs.set(key, job);
      }
      const draft = combineWorkoutDrafts(job.sending, job.pending);
      if (draft?.routines) state.record.routines = structuredClone(draft.routines);
      if (draft?.changes) applyWorkoutChanges(state.record.routines, draft.changes);
      if (job.pending && !job.processing) flushWorkoutSave(job);
    }
    function workoutStatus() {
      return workoutSaveJobs.get(workoutSaveKey(state.memberName,state.selectedDate))?.status || '';
    }
    function updateWorkoutSaveLabel() {
      const el=document.getElementById('workout-save-status');
      if(!el)return;
      const status=workoutStatus();
      el.textContent=status==='failed'?'저장 실패 · 다시 시도':status==='saving'?'저장 중…':status==='queued'?'변경사항 저장 준비 중…':status==='saved'?'저장 완료 ✓':'세트를 누르면 자동 저장돼요';
      el.classList.toggle('text-red-700',status==='failed');
      el.classList.toggle('text-[#475569]',status!=='failed');
      const retry=document.getElementById('workout-save-retry');
      if(retry)retry.classList.toggle('hidden',status!=='failed');
    }
    function enqueueWorkoutSave(routine, indexes) {
      if (routine && routine.routineType !== 'homework') return;
      if (!state.isLive || !state.workoutReadVerified) {
        showToast('운동을 저장하려면 최신 기록을 먼저 불러와 주세요.');
        return;
      }
      const member = state.memberName, date = state.selectedDate, key = workoutSaveKey(member, date);
      let job = workoutSaveJobs.get(key);
      if (!job) {
        job = { member, date, key, auth: appsWriteAuth(), status: '' };
        workoutSaveJobs.set(key, job);
      }
      // A routine addition (or a legacy routine with no usable ID/count)
      // needs the routines-only write. Identified sets use atomic changes.
      const count = Number(routine?.sets);
      const draft = routine?.id != null && String(routine.id) && Number.isInteger(count) && count <= 100 &&
        indexes.every(index => index >= 0 && index < count)
        ? { changes: indexes.map(index => ({ id: routine.id, index, checked: Boolean(routine.completedSets?.[index]) })) }
        : { routines: structuredClone(state.record.routines || []) };
      job.pending = combineWorkoutDrafts(job.pending, draft);
      persistWorkoutDraft(job);
      job.status = 'queued';
      if (job.timer) clearTimeout(job.timer);
      job.timer = setTimeout(() => { job.timer = null; flushWorkoutSave(job); }, 420);
      updateWorkoutSaveLabel();
    }

    async function flushWorkoutSave(job) {
      if (job.processing || !job.pending) return;
      job.processing = true;
      try {
        while (job.pending) {
          const draft = job.pending;
          job.pending = null;
          job.sending = draft;
          job.status = 'saving';
          updateWorkoutSaveLabel();
          try {
            if (draft.routines) {
              await writeAppsRecord({ data: { routines: draft.routines } }, job.member, job.date, job.auth);
            } else {
              for (let offset = 0; offset < draft.changes.length; offset += 100) {
                await writeAppsRecord({ action: 'setProgressBatch', changes: draft.changes.slice(offset, offset + 100) },
                  job.member, job.date, job.auth);
              }
            }
            job.sending = null;
            persistWorkoutDraft(job);
            if (!job.pending) job.status = 'saved';
          } catch {
            job.pending = combineWorkoutDrafts(draft, job.pending);
            job.sending = null;
            persistWorkoutDraft(job);
            job.status = 'failed';
            showToast('운동 저장 실패 · 다시 시도 버튼을 눌러주세요');
            return;
          }
        }
      } finally {
        job.processing = false;
        updateWorkoutSaveLabel();
      }
    }
    function retryWorkoutSave() {
      const job=workoutSaveJobs.get(workoutSaveKey(state.memberName,state.selectedDate));
      if(job){if(job.timer)clearTimeout(job.timer);job.timer=null;flushWorkoutSave(job);}
    }
    // Flush a pending set edit when switching tabs/apps; avoid leaving a
    // debounce timer idle during an iPhone background transition.
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='hidden'){
        workoutSaveJobs.forEach(job=>{
          if(job.timer){clearTimeout(job.timer);job.timer=null;}
          if(job.pending)flushWorkoutSave(job);
        });
      }
    });

    window.addEventListener('online',()=>{
      if(state.appMode!=='member'||!state.isLive)return;
      const job=workoutSaveJobs.get(workoutSaveKey(state.memberName,state.selectedDate));
      if(job?.pending?.changes&&!job.processing){
        job.auth=appsWriteAuth();
        void flushWorkoutSave(job);
      }
    });

    // --- UI Feedback ---
    let failedVideoUpload = null;
    let videoUploadInFlight = false;
    let videoUploadStatusTimer;
    function setVideoUploadStatus(message,pct,visible=true,detail='다른 기록도 확인할 수 있어요.') {
      const root=document.getElementById('video-upload-status');
      if(!root)return;
      root.classList.toggle('hidden',!visible);
      if(!visible)return;
      document.getElementById('video-upload-text').textContent=message;
      document.getElementById('video-upload-detail').textContent=detail;
      document.getElementById('video-upload-pct').textContent=Math.round(pct)+'%';
      document.getElementById('video-upload-bar').style.width=Math.max(0,Math.min(100,pct))+'%';
    }
    function showToast(msg, duration = 2200) {
      const t = document.getElementById('toast');
      t.textContent = msg;
      t.classList.remove('opacity-0');
      t.classList.add('opacity-100');
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(() => {
        t.classList.remove('opacity-100');
        t.classList.add('opacity-0');
      }, duration);
    }

    function triggerConfetti() {
      const colors = ['#3B82F6', '#2DD4BF', '#60A5FA', '#F59E0B', '#FFFFFF'];
      for (let i = 0; i < 20; i++) {
        const dot = document.createElement('div');
        dot.className = 'confetti-dot';
        dot.style.background = colors[i % colors.length];
        dot.style.left = (45 + (Math.random() * 10 - 5)) + '%';
        dot.style.top = '18%';
        dot.style.setProperty('--tx', ((Math.random() - 0.5) * 220) + 'px');
        dot.style.setProperty('--ty', (Math.random() * 160 - 40) + 'px');
        document.body.appendChild(dot);
        setTimeout(() => dot.remove(), 950);
      }
    }

    // --- Custom Timer Engine & Floating Bar ---
    function getConfiguredTimerSeconds() {
      const total = (Number(state.timer.customMin) || 0) * 60 + (Number(state.timer.customSec) || 0);
      return Math.max(5, total);
    }

    function updateFloatingTimerUI() {
      const bar = document.getElementById('floating-timer-bar');
      const fabWrap = document.getElementById('member-fab-wrap');
      if (!bar) return;
      if (state.appMode !== 'member' || state.timer.remaining <= 0) {
        bar.classList.add('hidden');
        if (fabWrap) { fabWrap.classList.remove('bottom-[138px]'); fabWrap.classList.add('bottom-20'); }
        return;
      }
      bar.classList.remove('hidden');
      if (fabWrap) { fabWrap.classList.remove('bottom-20'); fabWrap.classList.add('bottom-[138px]'); }
      document.getElementById('ft-time').textContent = formatMMSS(state.timer.remaining);
      document.getElementById('ft-sub').textContent = `휴식 타이머 · ${state.timer.setsDone}세트 완료`;
      document.getElementById('ft-toggle').textContent = state.timer.running ? '일시정지' : '재개';
    }

    function startTimerCountdown(sec) {
      if (state.timer.interval) {
        clearInterval(state.timer.interval);
        state.timer.interval = null;
      }
      const targetSec = typeof sec === 'number' ? Math.max(5, sec) : getConfiguredTimerSeconds();
      state.timer.total = targetSec;
      state.timer.remaining = targetSec;
      state.timer.running = true;
      runTimerTick();
      updateFloatingTimerUI();
      const badge = document.getElementById('rest-timer-badge');
      if (badge) badge.textContent = `⏱ ${formatMMSS(state.timer.remaining)}`;
    }

    function runTimerTick() {
      if (state.timer.interval) clearInterval(state.timer.interval);
      state.timer.interval = setInterval(() => {
        if (!state.timer.running) return;
        state.timer.remaining -= 1;
        if (state.timer.remaining <= 0) {
          clearInterval(state.timer.interval);
          state.timer.interval = null;
          state.timer.remaining = 0;
          state.timer.running = false;
          if (state.timer.soundOn) playTimerBeep();
          if (state.timer.vibrateOn && navigator.vibrate) {
            try { navigator.vibrate([180, 90, 180]); } catch {}
          }
          showToast('휴식 완료! 다음 세트 시작해볼까요? 💪');
          triggerConfetti();
        }
        updateFloatingTimerUI();
        const badge = document.getElementById('rest-timer-badge');
        if (badge) badge.textContent = state.timer.remaining > 0 ? `⏱ ${formatMMSS(state.timer.remaining)}` : '⏱ 타이머';
        const modalTime = document.getElementById('tm-live-display');
        if (modalTime) modalTime.textContent = formatMMSS(state.timer.remaining > 0 ? state.timer.remaining : getConfiguredTimerSeconds());
      }, 1000);
    }

    function stopTimer() {
      if (state.timer.interval) {
        clearInterval(state.timer.interval);
        state.timer.interval = null;
      }
      state.timer.running = false;
      state.timer.remaining = 0;
      updateFloatingTimerUI();
      const badge = document.getElementById('rest-timer-badge');
      if (badge) badge.textContent = '⏱ 타이머';
    }

    function openTimerModal() {
      let timerTab = 'rest'; // 'rest' | 'tempo'
      let tempoRunning = false;
      let tempoStep = 0; // 0,1,2 = 하강 1,2,3 | 3 = 정지 | 4 = 업!
      let tempoReps = 0;
      const tempoLabels = ['하강 1 · 천천히', '하강 2 · 버티기', '하강 3 · 집중', '정점 1초 정지!', '상승 · 힘껏 업! 🔥'];

      function renderTimerModalBody() {
        const displaySec = state.timer.remaining > 0 ? state.timer.remaining : getConfiguredTimerSeconds();
        openModal('운동 · 휴식 타이머 & 템포', `
          <div class="space-y-4">
            <div class="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F4F6F9]">
              <button type="button" data-ttab="rest" class="tm-tab-btn tap-scale py-2 rounded-xl text-[12px] font-extrabold transition ${timerTab === 'rest' ? 'bg-white text-[#1D4ED8] shadow-sm' : 'text-[#6B7280]'}">⏱ 휴식 타이머</button>
              <button type="button" data-ttab="tempo" class="tm-tab-btn tap-scale py-2 rounded-xl text-[12px] font-extrabold transition ${timerTab === 'tempo' ? 'bg-white text-[#0F766E] shadow-sm' : 'text-[#6B7280]'}">🎵 3-1-1 템포 가이드</button>
            </div>

            ${timerTab === 'rest' ? `
              <div class="p-5 rounded-[24px] hero-navy text-white text-center space-y-2">
                <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-[#5EEAD4]">${state.timer.running ? '카운트다운 진행 중' : '설정된 휴식 시간'}</span>
                <p id="tm-live-display" class="text-[42px] font-extrabold tabular-nums tracking-tight leading-none pt-1">${formatMMSS(displaySec)}</p>
                <div class="flex items-center justify-center gap-2 pt-2">
                  <button type="button" id="tm-minus-10" class="tap-scale px-3 py-1.5 rounded-xl bg-white/15 text-[12px] font-bold">-10초</button>
                  <button type="button" id="tm-start-btn" class="tap-scale px-5 py-1.5 rounded-xl bg-[#5EEAD4] text-[#0F172A] text-[13px] font-extrabold">${state.timer.running ? '일시정지' : '시작하기'}</button>
                  <button type="button" id="tm-plus-10" class="tap-scale px-3 py-1.5 rounded-xl bg-white/15 text-[12px] font-bold">+10초</button>
                </div>
              </div>

              <div>
                <p class="text-[12px] font-bold text-[#4B5563] mb-2">원터치 프리셋</p>
                <div class="grid grid-cols-4 gap-2">
                  ${[30, 60, 90, 120].map(sec => `
                    <button type="button" data-tsec="${sec}" class="tm-preset-btn tap-scale py-2.5 rounded-2xl text-[12px] font-bold ${getConfiguredTimerSeconds() === sec ? 'card-blue text-white' : 'bg-[#F4F6F9] text-[#111827]'}">${sec >= 60 && sec % 60 === 0 ? (sec / 60) + '분' : sec + '초'}</button>
                  `).join('')}
                </div>
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <div class="p-3 rounded-2xl bg-[#F4F6F9]">
                  <label class="text-[11px] font-bold text-[#6B7280] block mb-1">직접 입력 (분)</label>
                  <input id="tm-min-inp" type="number" min="0" max="30" value="${state.timer.customMin}" class="w-full bg-white rounded-xl px-3 py-2 text-[14px] font-bold tabular-nums" />
                </div>
                <div class="p-3 rounded-2xl bg-[#F4F6F9]">
                  <label class="text-[11px] font-bold text-[#6B7280] block mb-1">직접 입력 (초)</label>
                  <input id="tm-sec-inp" type="number" min="0" max="59" value="${state.timer.customSec}" class="w-full bg-white rounded-xl px-3 py-2 text-[14px] font-bold tabular-nums" />
                </div>
              </div>

              <div class="p-3.5 rounded-2xl bg-[#EFF6FF] flex items-center justify-between">
                <div>
                  <p class="text-[13px] font-bold text-[#111827]">오늘 완료 세트 카운터</p>
                  <p class="text-[11px] text-[#1D4ED8]">운동 체크 시 자동으로 올라가요</p>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" id="tm-set-dec" class="tap-scale w-8 h-8 rounded-xl bg-white text-[#111827] font-bold shadow-sm">-</button>
                  <span class="text-[16px] font-extrabold text-[#1D4ED8] tabular-nums w-8 text-center">${state.timer.setsDone}</span>
                  <button type="button" id="tm-set-inc" class="tap-scale w-8 h-8 rounded-xl bg-[#1D4ED8] text-white font-bold shadow-sm">+</button>
                </div>
              </div>

              <div class="space-y-2">
                <label class="flex items-center justify-between p-3 rounded-2xl bg-[#F4F6F9] cursor-pointer">
                  <span class="text-[13px] font-semibold text-[#111827]">운동 체크 시 휴식 타이머 자동 시작</span>
                  <input id="tm-auto-chk" type="checkbox" ${state.timer.autoStartOnCheck ? 'checked' : ''} class="w-4 h-4 accent-[#1D4ED8]" />
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <label class="flex items-center justify-between p-3 rounded-2xl bg-[#F4F6F9] cursor-pointer">
                    <span class="text-[12px] font-semibold text-[#111827]">종료 알림음</span>
                    <input id="tm-sound-chk" type="checkbox" ${state.timer.soundOn ? 'checked' : ''} class="w-4 h-4 accent-[#1D4ED8]" />
                  </label>
                  <label class="flex items-center justify-between p-3 rounded-2xl bg-[#F4F6F9] cursor-pointer">
                    <span class="text-[12px] font-semibold text-[#111827]">진동 알림</span>
                    <input id="tm-vib-chk" type="checkbox" ${state.timer.vibrateOn ? 'checked' : ''} class="w-4 h-4 accent-[#1D4ED8]" />
                  </label>
                </div>
              </div>
            ` : `
              <div class="p-6 rounded-[24px] hero-navy text-white text-center space-y-3">
                <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-white/15 text-[#5EEAD4]">혼자 운동할 때 3-1-1 박자 코치</span>
                <p id="tp-phase-text" class="text-[24px] font-extrabold pt-1">${tempoRunning ? tempoLabels[tempoStep] : '준비되시면 시작을 누르세요'}</p>
                <div class="grid grid-cols-5 gap-1.5 pt-1">
                  ${['1', '2', '3', '정지', '업'].map((lb, idx) => `
                    <div id="tp-dot-${idx}" class="py-2 rounded-xl text-[11px] font-extrabold transition ${tempoRunning && tempoStep === idx ? 'bg-[#5EEAD4] text-[#0F172A]' : 'bg-white/10 text-white/60'}">${lb}</div>
                  `).join('')}
                </div>
                <p id="tp-reps-text" class="text-[14px] font-bold text-[#93C5FD] tabular-nums pt-1">완료 횟수: ${tempoReps}회</p>
                <div class="flex items-center justify-center gap-2 pt-2">
                  <button type="button" id="tp-toggle-btn" class="tap-scale px-6 py-2.5 rounded-2xl bg-[#5EEAD4] text-[#0F172A] text-[13px] font-extrabold">${tempoRunning ? '일시정지' : '박자 시작하기'}</button>
                  <button type="button" id="tp-reset-btn" class="tap-scale px-4 py-2.5 rounded-2xl bg-white/15 text-white text-[13px] font-bold">초기화</button>
                </div>
              </div>
              <p class="text-[12px] text-[#4B5563] bg-[#F4F6F9] p-3.5 rounded-2xl leading-relaxed">
                트레이너가 옆에서 숫자를 세어주듯 <strong>3초 천천히 내리고 → 1초 정지 → 힘껏 상승</strong> 리듬을 소리와 진동으로 맞춰줍니다.
              </p>
            `}
          </div>
        `);

        document.querySelectorAll('.tm-tab-btn').forEach(b => {
          b.addEventListener('click', () => {
            timerTab = b.dataset.ttab;
            if (timerTab !== 'tempo') { stopTempoPacer(); tempoRunning = false; }
            renderTimerModalBody();
          });
        });

        if (timerTab === 'rest') {
          document.querySelectorAll('.tm-preset-btn').forEach(b => {
            b.addEventListener('click', () => {
              const s = Number(b.dataset.tsec);
              state.timer.customMin = Math.floor(s / 60);
              state.timer.customSec = s % 60;
              saveTimerPrefsLocal();
              startTimerCountdown(s);
              renderTimerModalBody();
            });
          });
          document.getElementById('tm-minus-10').addEventListener('click', () => {
            if (state.timer.remaining > 0) state.timer.remaining = Math.max(5, state.timer.remaining - 10);
            else {
              const next = Math.max(5, getConfiguredTimerSeconds() - 10);
              state.timer.customMin = Math.floor(next / 60);
              state.timer.customSec = next % 60;
              saveTimerPrefsLocal();
            }
            updateFloatingTimerUI();
            renderTimerModalBody();
          });
          document.getElementById('tm-plus-10').addEventListener('click', () => {
            if (state.timer.remaining > 0) state.timer.remaining += 10;
            else {
              const next = getConfiguredTimerSeconds() + 10;
              state.timer.customMin = Math.floor(next / 60);
              state.timer.customSec = next % 60;
              saveTimerPrefsLocal();
            }
            updateFloatingTimerUI();
            renderTimerModalBody();
          });
          document.getElementById('tm-start-btn').addEventListener('click', () => {
            if (state.timer.running) {
              state.timer.running = false;
              updateFloatingTimerUI();
            } else if (state.timer.remaining > 0) {
              state.timer.running = true;
              runTimerTick();
              updateFloatingTimerUI();
            } else {
              startTimerCountdown(getConfiguredTimerSeconds());
            }
            renderTimerModalBody();
          });
          const applyCustomInputs = () => {
            const m = Math.max(0, Math.min(30, Number(document.getElementById('tm-min-inp').value) || 0));
            const s = Math.max(0, Math.min(59, Number(document.getElementById('tm-sec-inp').value) || 0));
            state.timer.customMin = m;
            state.timer.customSec = s;
            saveTimerPrefsLocal();
            const disp = document.getElementById('tm-live-display');
            if (disp && state.timer.remaining <= 0) disp.textContent = formatMMSS(getConfiguredTimerSeconds());
          };
          document.getElementById('tm-min-inp').addEventListener('input', applyCustomInputs);
          document.getElementById('tm-sec-inp').addEventListener('input', applyCustomInputs);
          document.getElementById('tm-set-dec').addEventListener('click', () => {
            state.timer.setsDone = Math.max(0, state.timer.setsDone - 1);
            updateFloatingTimerUI();
            renderTimerModalBody();
          });
          document.getElementById('tm-set-inc').addEventListener('click', () => {
            state.timer.setsDone += 1;
            updateFloatingTimerUI();
            renderTimerModalBody();
          });
          document.getElementById('tm-auto-chk').addEventListener('change', e => {
            state.timer.autoStartOnCheck = e.target.checked;
            saveTimerPrefsLocal();
          });
          document.getElementById('tm-sound-chk').addEventListener('change', e => {
            state.timer.soundOn = e.target.checked;
            saveTimerPrefsLocal();
          });
          document.getElementById('tm-vib-chk').addEventListener('change', e => {
            state.timer.vibrateOn = e.target.checked;
            saveTimerPrefsLocal();
          });
        } else {
          document.getElementById('tp-toggle-btn').addEventListener('click', () => {
            if (tempoRunning) {
              stopTempoPacer();
              tempoRunning = false;
              renderTimerModalBody();
            } else {
              tempoRunning = true;
              const tickTempo = () => {
                const ph = document.getElementById('tp-phase-text');
                const rp = document.getElementById('tp-reps-text');
                if (!ph) { stopTempoPacer(); return; }
                ph.textContent = tempoLabels[tempoStep];
                for (let i = 0; i < 5; i++) {
                  const dot = document.getElementById('tp-dot-' + i);
                  if (dot) dot.className = `py-2 rounded-xl text-[11px] font-extrabold transition ${tempoStep === i ? 'bg-[#5EEAD4] text-[#0F172A]' : 'bg-white/10 text-white/60'}`;
                }
                if (state.timer.soundOn) {
                  playTempoTone(tempoStep === 4 ? 880 : (tempoStep === 3 ? 620 : 440), 0.11);
                }
                if (tempoStep === 4) {
                  tempoReps += 1;
                  if (rp) rp.textContent = `완료 횟수: ${tempoReps}회`;
                }
                tempoStep = (tempoStep + 1) % 5;
              };
              renderTimerModalBody();
              tickTempo();
              __tempoInterval = setInterval(tickTempo, 1000);
            }
          });
          document.getElementById('tp-reset-btn').addEventListener('click', () => {
            stopTempoPacer();
            tempoRunning = false;
            tempoStep = 0;
            tempoReps = 0;
            renderTimerModalBody();
          });
        }
      }
      renderTimerModalBody();
    }

    // --- Barbell Plate Calculator Modal ---
    function computePlatesPerSide(targetWeight, barWeight) {
      const plates = [20, 15, 10, 5, 2.5, 1.25];
      let perSide = Math.max(0, (targetWeight - barWeight) / 2);
      const result = [];
      plates.forEach(p => {
        while (perSide >= p - 0.001) {
          result.push(p);
          perSide -= p;
        }
      });
      return { plates: result, remainder: Math.round(perSide * 100) / 100 };
    }

    function openPlateCalcModal() {
      function renderPlateModal() {
        const { targetWeight, barWeight } = state.plateCalc;
        const { plates, remainder } = computePlatesPerSide(targetWeight, barWeight);
        const grouped = {};
        plates.forEach(p => { grouped[p] = (grouped[p] || 0) + 1; });
        const plateColor = p => p >= 20 ? '#1E3A8A' : p >= 15 ? '#0F766E' : p >= 10 ? '#2563EB' : p >= 5 ? '#14B8A6' : '#64748B';
        const plateHeight = p => p >= 20 ? 58 : p >= 15 ? 50 : p >= 10 ? 42 : p >= 5 ? 34 : 26;

        openModal('바벨 원판(플레이트) 계산기', `
          <div class="space-y-4">
            <div class="p-4 rounded-[22px] bg-[#F4F6F9] space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-[12px] font-bold text-[#4B5563]">목표 총 무게</span>
                <div class="flex gap-1">
                  ${[20, 15].map(bw => `
                    <button type="button" data-bw="${bw}" class="pc-bar-btn px-2.5 py-1 rounded-full text-[11px] font-bold ${barWeight === bw ? 'hero-navy text-white' : 'bg-white text-[#4B5563]'}">바벨 ${bw}kg</button>
                  `).join('')}
                </div>
              </div>
              <div class="flex items-center justify-between gap-2">
                <button type="button" id="pc-minus" class="tap-scale w-11 h-11 rounded-2xl bg-white text-[#111827] text-[15px] font-extrabold shadow-sm">-2.5</button>
                <div class="flex-1 text-center">
                  <input id="pc-target-inp" type="number" step="2.5" min="15" max="300" value="${targetWeight}" class="w-28 text-center text-[30px] font-extrabold text-[#1E3A8A] tabular-nums bg-transparent focus:outline-none" />
                  <span class="text-[15px] font-bold text-[#6B7280]">kg</span>
                </div>
                <button type="button" id="pc-plus" class="tap-scale w-11 h-11 rounded-2xl bg-[#1D4ED8] text-white text-[15px] font-extrabold shadow-sm">+2.5</button>
              </div>
              <div class="flex justify-center gap-1.5 flex-wrap">
                ${[40, 60, 80, 100].map(w => `
                  <button type="button" data-qw="${w}" class="pc-quick-btn px-3 py-1 rounded-full bg-white text-[11px] font-bold text-[#1D4ED8] shadow-sm">${w}kg</button>
                `).join('')}
              </div>
            </div>

            <!-- Visual Barbell -->
            <div class="p-5 rounded-[22px] hero-navy text-white space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold text-[#5EEAD4]">한쪽당 꽂을 원판</span>
                <span class="text-[11px] text-white/75">빈 바 ${barWeight}kg 기준</span>
              </div>
              <div class="h-20 flex items-center justify-center overflow-hidden">
                <div class="flex items-center">
                  ${[...plates].reverse().map(p => `<div style="height:${plateHeight(p)}px;background:${plateColor(p)}" class="w-3 rounded-sm border border-white/40 mx-[1px]"></div>`).join('')}
                  <div class="w-24 h-2.5 bg-white/80 rounded-full mx-1"></div>
                  ${plates.map(p => `<div style="height:${plateHeight(p)}px;background:${plateColor(p)}" class="w-3 rounded-sm border border-white/40 mx-[1px]"></div>`).join('')}
                </div>
              </div>
              <p class="text-center text-[14px] font-extrabold">
                ${plates.length ? Object.entries(grouped).map(([p, c]) => `${p}kg × ${c}장`).join(' + ') : '빈 바만 사용 (추가 원판 없음)'}
              </p>
              ${remainder > 0 ? `<p class="text-center text-[11px] text-[#FDE68A]">남는 무게: 양쪽 합 ${(remainder * 2).toFixed(1)}kg (최소 원판 1.25kg)</p>` : ''}
            </div>
          </div>
        `);

        document.querySelectorAll('.pc-bar-btn').forEach(b => {
          b.addEventListener('click', () => {
            state.plateCalc.barWeight = Number(b.dataset.bw);
            renderPlateModal();
          });
        });
        document.querySelectorAll('.pc-quick-btn').forEach(b => {
          b.addEventListener('click', () => {
            state.plateCalc.targetWeight = Number(b.dataset.qw);
            renderPlateModal();
          });
        });
        document.getElementById('pc-minus').addEventListener('click', () => {
          state.plateCalc.targetWeight = Math.max(state.plateCalc.barWeight, state.plateCalc.targetWeight - 2.5);
          renderPlateModal();
        });
        document.getElementById('pc-plus').addEventListener('click', () => {
          state.plateCalc.targetWeight = Math.min(300, state.plateCalc.targetWeight + 2.5);
          renderPlateModal();
        });
        document.getElementById('pc-target-inp').addEventListener('change', e => {
          state.plateCalc.targetWeight = Math.max(0, Number(e.target.value) || state.plateCalc.barWeight);
          renderPlateModal();
        });
      }
      renderPlateModal();
    }

    // --- Ounwan (오늘 운동 완료) Quest Card Image Generator ---
    function openOunwanCardModal() {
      const wr = getWorkoutRate();
      const ds = getDietStats();
      const chk = state.record.dailyCheckin || {};
      const streak = state.insights?.careSummary?.workoutDays || state.workoutDays.length || 1;
      const coachMsg = (getMemberManualCoachNote() || getDailyWorkoutPoint(state.selectedDate, state.record, state.insights).note).slice(0, 62);

      const q1Done = (wr.total > 0 && wr.done >= wr.total) || chk.workout === 'done';
      const q2Done = ds.water >= 2000;
      const q3Done = ds.loggedCount > 0 || chk.diet === 'done';
      const clearedCount = [q1Done, q2Done, q3Done].filter(Boolean).length;

      // 운동을 완료하면 100% 달성 처리 (수분/식단 미달 시에도 100% 클리어 성취감 제공)
      const questPct = q1Done ? 100 : (wr.total > 0 ? wr.pct : 0);
      const isAllClear = questPct >= 100;

      // 아쉬운 점 / 보완 포인트 자동 생성
      const improvements = [];
      if (!q1Done) improvements.push(`남은 운동 ${Math.max(1, wr.total - wr.done)}종목 마무리하기`);
      if (!q2Done) improvements.push(`수분 ${((2000 - ds.water) / 1000).toFixed(1)}L 추가 보충 (부종·피로 완화)`);
      if (!q3Done) improvements.push('식단 1끼 이상 기록해 영양 밸런스 체크하기');
      const focusText = improvements.length
        ? improvements.slice(0, 2).join(' · ')
        : '운동·수분·식단 밸런스 완벽! 충분한 수면으로 근회복을 마무리하세요.';

      const shareText = `[FIT-CONNECT 퀘스트] ${state.memberName}님 · ${state.selectedDate}\n${isAllClear ? 'QUEST CLEAR 100%!' : `퀘스트 ${questPct}% 진행 중`} (루틴 ${wr.done}/${wr.total} · 수분 ${(ds.water / 1000).toFixed(1)}L · 연속 ${streak}일)`;

      openModal('오늘의 퀘스트 카드 저장', `
        <div class="space-y-4">
          <div class="rounded-[22px] overflow-hidden shadow-xl bg-[#060B19]">
            <canvas id="ounwan-canvas" width="720" height="880" class="hidden"></canvas>
            <img id="ounwan-img-preview" alt="오운완 퀘스트 카드" class="w-full h-auto block" />
          </div>
          <p class="text-[11px] text-center text-[#6B7280]">아이폰·카톡에서는 위 이미지를 꾹 눌러서도 바로 저장할 수 있어요</p>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="btn-download-ounwan" class="tap-scale py-3.5 rounded-2xl hero-navy text-white text-[13px] font-extrabold">이미지 저장 · 공유</button>
            <button type="button" id="btn-copy-ounwan" class="tap-scale py-3.5 rounded-2xl card-teal text-white text-[13px] font-extrabold">문구 복사하기</button>
          </div>
        </div>
      `);

      const canvas = document.getElementById('ounwan-canvas');
      const ctx = canvas.getContext('2d');

      // Deep Obsidian Gradient
      const grad = ctx.createLinearGradient(0, 0, 720, 880);
      grad.addColorStop(0, '#060B19');
      grad.addColorStop(0.52, '#0F1E42');
      grad.addColorStop(1, '#092B34');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 880);

      // Subtle HUD Grid
      ctx.strokeStyle = 'rgba(255,255,255,0.03)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < 720; gx += 40) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, 880); ctx.stroke();
      }
      for (let gy = 40; gy < 880; gy += 40) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(720, gy); ctx.stroke();
      }

      // Ambient Glows
      const g1 = ctx.createRadialGradient(600, 120, 10, 600, 120, 260);
      g1.addColorStop(0, 'rgba(59, 130, 246, 0.28)');
      g1.addColorStop(1, 'rgba(59, 130, 246, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, 720, 880);

      const g2 = ctx.createRadialGradient(120, 760, 10, 120, 760, 260);
      g2.addColorStop(0, 'rgba(20, 184, 166, 0.24)');
      g2.addColorStop(1, 'rgba(20, 184, 166, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, 720, 880);

      // Outer Frame
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(24, 24, 672, 832, 32);
      ctx.stroke();

      // Top HUD Header
      ctx.fillStyle = '#60A5FA';
      ctx.font = '800 18px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText('FIT-CONNECT // DAILY QUEST', 56, 76);

      // Status Pill
      if (isAllClear) {
        ctx.fillStyle = '#5EEAD4';
        ctx.beginPath();
        ctx.roundRect(472, 48, 192, 40, 20);
        ctx.fill();
        ctx.fillStyle = '#06131F';
        ctx.font = '800 17px "Pretendard Variable", Pretendard, sans-serif';
        ctx.fillText('QUEST CLEAR ✓', 498, 74);
      } else {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
        ctx.strokeStyle = '#60A5FA';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(458, 48, 206, 40, 20);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#93C5FD';
        ctx.font = '800 17px "Pretendard Variable", Pretendard, sans-serif';
        ctx.fillText(`IN PROGRESS · ${questPct}%`, 480, 74);
      }

      // Member & Day Streak
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '600 22px "Pretendard Variable", Pretendard, sans-serif';
      const volFun = computeTodayVolumeFun();
      const volStr = volFun.totalKg > 0 ? `  ·  ${volFun.totalKg.toLocaleString()}kg (${volFun.analogy})` : `  ·  STREAK DAY ${String(streak).padStart(2, '0')}`;
      ctx.fillText(`${state.selectedDate}${volStr}`, 56, 132);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(`${state.memberName}님의 오늘 퀘스트`, 56, 192);

      // XP Progress Bar
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath();
      ctx.roundRect(56, 222, 608, 22, 11);
      ctx.fill();

      const barW = Math.max(24, Math.round((608 * questPct) / 100));
      const barGrad = ctx.createLinearGradient(56, 0, 664, 0);
      barGrad.addColorStop(0, '#3B82F6');
      barGrad.addColorStop(1, '#5EEAD4');
      ctx.fillStyle = barGrad;
      ctx.beginPath();
      ctx.roundRect(56, 222, barW, 22, 11);
      ctx.fill();

      ctx.fillStyle = '#5EEAD4';
      ctx.font = '800 18px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(`${questPct}% ACHIEVED`, 56, 272);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '600 18px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(`${clearedCount} / 3 CHECKPOINTS`, 464, 272);

      // 3 Quest Objective Cards
      const quests = [
        { code: 'MAIN QUEST', title: '오늘의 운동 루틴', sub: `${wr.done}/${wr.total} 종목 완료`, done: q1Done },
        { code: 'SUB QUEST 01', title: '수분 2.0L 채우기', sub: `${(ds.water / 1000).toFixed(1)}L / 2.0L`, done: q2Done },
        { code: 'SUB QUEST 02', title: '식단 · 컨디션 체크', sub: `${ds.loggedCount}끼 기록`, done: q3Done }
      ];

      quests.forEach((q, idx) => {
        const y = 304 + idx * 102;
        ctx.fillStyle = q.done ? 'rgba(20, 184, 166, 0.12)' : 'rgba(255, 255, 255, 0.05)';
        ctx.strokeStyle = q.done ? 'rgba(94, 234, 212, 0.45)' : 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(56, y, 608, 86, 20);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = q.done ? '#5EEAD4' : 'rgba(255,255,255,0.1)';
        ctx.beginPath();
        ctx.arc(102, y + 43, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = q.done ? '#06131F' : 'rgba(255,255,255,0.45)';
        ctx.font = '800 18px "Pretendard Variable", Pretendard, sans-serif';
        ctx.fillText(q.done ? '✓' : '·', q.done ? 95 : 99, y + 49);

        ctx.fillStyle = q.done ? '#5EEAD4' : '#60A5FA';
        ctx.font = '800 13px "Pretendard Variable", Pretendard, sans-serif';
        ctx.fillText(q.code, 138, y + 32);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 22px "Pretendard Variable", Pretendard, sans-serif';
        ctx.fillText(q.title, 138, y + 63);

        ctx.fillStyle = q.done ? '#5EEAD4' : 'rgba(255,255,255,0.72)';
        ctx.font = '700 18px "Pretendard Variable", Pretendard, sans-serif';
        ctx.fillText(q.sub, 500, y + 50);
      });

      // Next Focus / 보완할 점 Card
      ctx.fillStyle = improvements.length ? 'rgba(245, 158, 11, 0.10)' : 'rgba(20, 184, 166, 0.14)';
      ctx.strokeStyle = improvements.length ? 'rgba(251, 191, 36, 0.40)' : 'rgba(94, 234, 212, 0.40)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(56, 622, 608, 102, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = improvements.length ? '#FBBF24' : '#5EEAD4';
      ctx.font = '800 14px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(improvements.length ? 'NEXT FOCUS · 보완 포인트' : 'ALL CLEAR · 오늘의 피드백', 82, 654);

      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.font = '600 19px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(focusText.slice(0, 32), 82, 686);
      if (focusText.length > 32) ctx.fillText(focusText.slice(32, 64), 82, 712);

      // Bottom Coach Briefing Strip
      ctx.fillStyle = 'rgba(30, 58, 138, 0.42)';
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(56, 738, 608, 92, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#60A5FA';
      ctx.font = '800 14px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(coachMsg ? 'COACH BRIEFING' : '운동일지', 82, 770);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '500 18px "Pretendard Variable", Pretendard, sans-serif';
      ctx.fillText(coachMsg ? coachMsg.slice(0, 32) : '운동 기록을 확인해 보세요.', 82, 795);
      if (coachMsg.length > 32) ctx.fillText(coachMsg.slice(32, 62), 82, 818);

      const dataUrl = canvas.toDataURL('image/png');
      const prevImg = document.getElementById('ounwan-img-preview');
      if (prevImg) prevImg.src = dataUrl;

      document.getElementById('btn-download-ounwan').addEventListener('click', async () => {
        try {
          if (navigator.share && canvas.toBlob) {
            const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
            if (blob) {
              const file = new File([blob], `fit-connect-quest-${state.selectedDate}.png`, { type: 'image/png' });
              if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: 'FIT-CONNECT 오늘의 퀘스트' });
                return;
              }
            }
          }
          const link = document.createElement('a');
          link.download = `fit-connect-quest-${state.selectedDate}.png`;
          link.href = dataUrl;
          link.click();
          showToast('퀘스트 카드 이미지가 저장되었어요!');
        } catch {
          showToast('위 이미지를 꾹 눌러 사진첩에 저장해 보세요');
        }
      });
      document.getElementById('btn-copy-ounwan').addEventListener('click', () => {
        copyTextSafe(shareText);
        showToast('퀘스트 문구가 복사되었어요!');
      });
    }

    function addWaterCup(mlDelta) {
      state.record.diet.water = Math.max(0, (Number(state.record.diet.water) || 0) + mlDelta);
      try {
        localStorage.setItem(`fit_water_${state.memberName}_${state.selectedDate}`, String(state.record.diet.water));
      } catch {}
      showToast(mlDelta > 0 ? `물 ${mlDelta}ml 추가! (총 ${(state.record.diet.water / 1000).toFixed(2)}L)` : `수분 기록 조정 (${(state.record.diet.water / 1000).toFixed(2)}L)`);
      renderAll();
      savePatchLive({ diet: { water: state.record.diet.water } });
    }

    function openModal(title, htmlContent, fullScreen = false) {
      document.getElementById("modal-backdrop").classList.toggle("coach-fullscreen", fullScreen);
      document.getElementById("modal-panel").scrollTop = 0;
      document.getElementById('modal-title').textContent = title;
      document.getElementById('modal-body').innerHTML = htmlContent;
      const b = document.getElementById('modal-backdrop');
      b.classList.remove('hidden');
      b.classList.add('flex');
    }

    let __tempoInterval = null;
    function stopTempoPacer() {
      if (__tempoInterval) {
        clearInterval(__tempoInterval);
        __tempoInterval = null;
      }
    }

    function closeModal() {
      stopTempoPacer();
      const b = document.getElementById('modal-backdrop');
      b.classList.add('hidden');
      b.classList.remove('flex', 'coach-fullscreen');
      const memberLink = document.getElementById('member-link-copy-value');
      if (memberLink) memberLink.value = '';
      const noticeMessage=document.getElementById('journal-notice-message');
      if(noticeMessage)noticeMessage.value='';
      document.getElementById('modal-body')?.querySelectorAll('video').forEach(video => video.pause());
      if(coachReturnScroll!==null){const at=coachReturnScroll;coachReturnScroll=null;requestAnimationFrame(()=>window.scrollTo(0,at));}
    }

    // --- Metrics & Visual SVGs ---
    function isRoutineDone(r) {
      if (!r) return false;
      if (r.routineType !== 'homework') return true; // PT 수업은 코치와 이미 수행한 수업 기록
      return Array.isArray(r.completedSets) && r.completedSets.some(Boolean);
    }

    function getWorkoutRate() {
      const rs = state.record.routines || [];
      if (!rs.length) return { done: 0, total: 0, pct: 0 };
      const done = rs.filter(isRoutineDone).length;
      return { done, total: rs.length, pct: Math.round((done / rs.length) * 100) };
    }

    function getDietStats() {
      const d = state.record.diet || {};
      const keys = ['breakfast', 'lunch', 'dinner', 'snack'];
      let kcal = 0, carb = 0, prot = 0, fat = 0, loggedCount = 0;
      keys.forEach(k => {
        const m = d[k] || {};
        const c = Number(m.cal) || 0;
        const hasPhotos = Array.isArray(m.photos) && m.photos.length > 0;
        if (c > 0 || String(m.desc || '').trim() || hasPhotos) loggedCount++;
        kcal += c;
        carb += Number(m.carb) || 0;
        prot += Number(m.prot) || 0;
        fat += Number(m.fat) || 0;
      });
      const macroSum = carb + prot + fat;
      return {
        kcal,
        pct: Math.min(100, Math.round((kcal / state.targetKcal) * 100)),
        loggedCount,
        carbPct: macroSum ? Math.round((carb / macroSum) * 100) : 45,
        protPct: macroSum ? Math.round((prot / macroSum) * 100) : 35,
        fatPct: macroSum ? Math.round((fat / macroSum) * 100) : 20,
        water: Number(d.water) || 0
      };
    }

    function computeCareScore() {
      const wr = getWorkoutRate();
      const ds = getDietStats();
      const chk = state.record.dailyCheckin || {};
      const weekDays = state.insights?.careSummary?.workoutDays || 0;
      let score = 55 + Math.min(20, weekDays * 6) + Math.round(wr.pct * 0.15);
      if (chk.workout === 'done') score += 5;
      if (chk.diet === 'done') score += 4;
      if (ds.loggedCount > 0) score += 3;
      return Math.min(100, score);
    }

    function heroRingsSvg(scorePct, kcalPct, routinePct) {
      const rings = [
        { r: 44, pct: scorePct, color: '#60A5FA', track: 'rgba(255,255,255,0.16)' },
        { r: 33, pct: Math.max(8, kcalPct), color: '#5EEAD4', track: 'rgba(255,255,255,0.14)' },
        { r: 22, pct: Math.max(8, routinePct), color: '#FFFFFF', track: 'rgba(255,255,255,0.12)' }
      ];
      return `
        <svg width="106" height="106" class="-rotate-90" viewBox="0 0 106 106">
          ${rings.map(ring => {
            const circ = 2 * Math.PI * ring.r;
            const offset = circ - (Math.min(100, ring.pct) / 100) * circ;
            return `
              <circle cx="53" cy="53" r="${ring.r}" fill="none" stroke="${ring.track}" stroke-width="7.5"/>
              <circle cx="53" cy="53" r="${ring.r}" fill="none" stroke="${ring.color}" stroke-width="7.5" stroke-linecap="round"
                stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" class="transition-all duration-500"/>
            `;
          }).join('')}
        </svg>
      `;
    }

    function miniRing(pct) {
      const r = 16;
      const c = 2 * Math.PI * r;
      const offset = c - (Math.min(100, pct) / 100) * c;
      return `
        <svg width="42" height="42" class="-rotate-90" viewBox="0 0 42 42">
          <circle cx="21" cy="21" r="${r}" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="4.5"/>
          <circle cx="21" cy="21" r="${r}" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round"
            stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" class="transition-all duration-500"/>
        </svg>
      `;
    }

    function weeklyCurveSvg() {
      const wr = getWorkoutRate();
      const pts = state.weekDays.map((d, i) => {
        const isSel = d.fullDate === state.selectedDate;
        const worked = state.workoutDays.includes(d.fullDate);
        let val = worked ? 82 : 24;
        if (isSel) val = Math.max(val, wr.pct > 0 ? wr.pct : (state.record.dailyCheckin.workout === 'done' ? 85 : 35));
        const x = 16 + i * 52;
        const y = 74 - (val / 100) * 56;
        return { x, y, day: d.day, isSel, worked };
      });
      let pathD = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const cpX = (pts[i].x + pts[i + 1].x) / 2;
        pathD += ` C ${cpX} ${pts[i].y}, ${cpX} ${pts[i + 1].y}, ${pts[i + 1].x} ${pts[i + 1].y}`;
      }
      const areaD = `${pathD} L ${pts[pts.length - 1].x} 82 L ${pts[0].x} 82 Z`;
      return `
        <svg viewBox="0 0 344 96" class="w-full h-24 overflow-visible">
          <defs>
            <linearGradient id="liveCurve" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#1D4ED8"/><stop offset="100%" stop-color="#14B8A6"/></linearGradient>
            <linearGradient id="liveFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2563EB" stop-opacity="0.20"/><stop offset="100%" stop-color="#14B8A6" stop-opacity="0.0"/></linearGradient>
          </defs>
          <path d="${areaD}" fill="url(#liveFill)"/>
          <path d="${pathD}" fill="none" stroke="url(#liveCurve)" stroke-width="2.8" stroke-linecap="round"/>
          ${pts.map(pt => `
            <circle cx="${pt.x}" cy="${pt.y}" r="${pt.isSel ? 5.5 : 3.5}" fill="${pt.isSel ? '#14B8A6' : (pt.worked ? '#1D4ED8' : '#CBD5E1')}" stroke="#FFFFFF" stroke-width="2"/>
            <text x="${pt.x}" y="95" text-anchor="middle" font-size="10" font-weight="${pt.isSel ? '800' : '600'}" fill="${pt.isSel ? '#1D4ED8' : '#9CA3AF'}">${pt.day}</text>
          `).join('')}
        </svg>
      `;
    }

    // --- Member Modals ---
    function openWorkoutVerifyModal() {
      const wr = getWorkoutRate();
      const missions = [
        '오늘 사용한 기구 또는 덤벨과 함께 찍기 🏋️',
        '운동 후 물통이나 타올과 함께 브이(✌️) 인증하기',
        '헬스장 거울 또는 매트 위에서 현장 인증하기 💪'
      ];
      const missionIdx = state.selectedDate.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % missions.length;
      const dailyMission = missions[missionIdx];
      let verifiedPhoto = '';
      let intensity = '적당함';

      openModal('오늘 운동 현장 인증', `
        <div class="space-y-4">
          <div class="p-3.5 rounded-2xl hero-navy text-white space-y-1">
            <span class="text-[10px] font-extrabold text-[#5EEAD4]">TODAY'S VERIFY MISSION</span>
            <p class="text-[13px] font-bold">${dailyMission}</p>
            <p class="text-[11px] text-white/75">현재 루틴 완료: ${wr.done}/${wr.total}종목</p>
          </div>

          <div>
            <label class="tap-scale w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-[#3B82F6] bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center gap-2 text-[13px] font-extrabold cursor-pointer">
              <input id="wv-camera-input" type="file" accept="image/*" capture="environment" class="hidden" />
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              <span id="wv-photo-label">카메라로 현장 인증 찍기 (시각 자동 각인)</span>
            </label>
            <p id="wv-old-warn" class="hidden text-[11px] text-amber-600 font-semibold mt-1.5 px-1">⚠️ 이전에 저장된 사진일 수 있어요. 가능하면 지금 카메라로 바로 촬영해 주세요.</p>
            <img id="wv-photo-prev" src="" alt="운동 인증 사진" class="hidden mt-2.5 w-full h-44 object-cover rounded-2xl shadow-sm" />
          </div>

          <div>
            <p class="text-[12px] font-bold text-[#4B5563] mb-1.5">오늘 운동 강도</p>
            <div class="grid grid-cols-3 gap-1.5">
              ${['가벼움', '적당함', '불태움 🔥'].map(lv => `
                <button type="button" data-ilv="${lv}" class="wv-int-btn tap-scale py-2 rounded-xl text-[12px] font-bold ${lv === intensity ? 'hero-navy text-white' : 'bg-[#F4F6F9] text-[#4B5563]'}">${lv}</button>
              `).join('')}
            </div>
          </div>

          <button type="button" id="wv-submit-btn" class="tap-scale w-full py-3.5 rounded-2xl card-teal text-white text-[14px] font-extrabold shadow-md">
            운동 인증 완료하고 코치에게 알리기
          </button>
        </div>
      `);

      document.getElementById('wv-camera-input').addEventListener('change', async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        const warnEl = document.getElementById('wv-old-warn');
        if (f.lastModified && (Date.now() - f.lastModified > 3600000)) {
          warnEl.classList.remove('hidden');
        } else {
          warnEl.classList.add('hidden');
        }
        try {
          verifiedPhoto = await compressAndWatermarkPhoto(f, state.memberName);
          const prev = document.getElementById('wv-photo-prev');
          prev.src = verifiedPhoto;
          prev.classList.remove('hidden');
          document.getElementById('wv-photo-label').textContent = '실시간 워터마크 합성 완료 ✓ (다시 찍기)';
          showToast('현재 시각 워터마크가 합성되었어요');
        } catch {
          showToast('사진을 처리하지 못했어요');
        }
      });

      document.querySelectorAll('.wv-int-btn').forEach(b => {
        b.addEventListener('click', () => {
          intensity = b.dataset.ilv;
          document.querySelectorAll('.wv-int-btn').forEach(x => {
            const act = x.dataset.ilv === intensity;
            x.className = `wv-int-btn tap-scale py-2 rounded-xl text-[12px] font-bold ${act ? 'hero-navy text-white' : 'bg-[#F4F6F9] text-[#4B5563]'}`;
          });
        });
      });

      document.getElementById('wv-submit-btn').addEventListener('click', async () => {
        if (wr.total > 0 && wr.done === 0 && !verifiedPhoto) {
          showToast('루틴 1개 이상 체크 또는 현장 사진을 찍어주세요!');
          return;
        }
        state.record.dailyCheckin.workout = 'done';
        const vMemo = {
          id: 'verify-' + state.selectedDate,
          from: 'member',
          text: `[운동 인증 ${nowTimeHHMM()}] 강도: ${intensity} · 완료 ${wr.done}/${wr.total}종목${verifiedPhoto ? ' (현장 사진 첨부)' : ''}`,
          time: nowTimeHHMM(),
          ...(verifiedPhoto ? { photo: verifiedPhoto } : {})
        };
        const memos = Array.isArray(state.record.memos) ? state.record.memos.filter(m => m.id !== vMemo.id) : [];
        memos.push(vMemo);
        state.record.memos = memos;

        closeModal();
        triggerConfetti();
        showToast('오늘 운동 인증이 완료되었어요! 💪');
        renderAll();
        await Promise.allSettled([
          saveDailyCheckinLive({ ...state.record.dailyCheckin, workout: 'done' }),
          savePatchLive({ memos: state.record.memos })
        ]);
      });
    }

    function deleteMealPhoto(member, date, mealKey, auth) {
      return postRecords({ action: 'dietPhotoDelete', member, date, mealKey, ...auth });
    }

    async function saveMealLive(member, date, mealKey, updated, newPhoto) {
      const auth = appsWriteAuth();
      const { photos, photo, ...meal } = updated;
      // Native member records use the same database for text and photos.
      if (state.appMode !== 'member' || state.memberName !== member || !state.nativeDaily) {
        await writeAppsRecord({ action: 'patchData', patch: { diet: { [mealKey]: meal } } }, member, date, auth);
      }
      const recordsAuth = auth.password ? auth : state.session ? { session: state.session } : auth;
      const result = await postRecords({
        action: 'dietSave', member, date, ...recordsAuth,
        diet: { [mealKey]: { ...meal, ...(newPhoto ? { photos: Array.isArray(newPhoto)?newPhoto:[newPhoto] } : {}) } }
      });
      if (result?.status !== 'success') throw Error('식단 서버 저장 실패');
      const saved = result.data?.diet?.[mealKey];
      if (!saved || saved.desc !== meal.desc || String(saved.cal ?? '') !== String(meal.cal ?? '')) {
        throw Error('식단 서버 반영 확인 실패');
      }
      if (Array.isArray(meal.foods)) {
        const signature = foods => JSON.stringify(foods.map(v => [
          String(v.name || ''), Number(v.grams) || 0, String(v.display || ''),
          Number(v.kcal) || 0, Number(v.carb) || 0, Number(v.prot) || 0, Number(v.fat) || 0
        ]));
        if (!Array.isArray(saved.foods) || signature(saved.foods) !== signature(meal.foods)) {
          throw Error('음식별 기록 서버 반영 확인 실패');
        }
      }
    }

    let foodCatalog;
    function loadFoodCatalog() {
      if (!foodCatalog) {
        foodCatalog = import('/fit-food-catalog.mjs').then(module => module.foods).catch(error => {
          foodCatalog = null;
          throw error;
        });
      }
      return foodCatalog;
    }

    function foodWeightBasis(food) {
      const name = food[0];
      if (/생것·조리 전/.test(name)) return '조리 전 생것(가식부)';
      if (/구운 후|조리 후|삶은|찐 |데친|구이|계란 프라이|스크램블|감자튀김|구운김|훈제/.test(name)) return '조리 후 중량';
      if (/밥|찌개|국$|계란찜|제육볶음|불고기|닭볶음탕|비빔밥|김밥|볶음밥|떡볶이|잡채|카레라이스|돈가스|치킨|피자|햄버거|라면|우동|쌀국수|짜장면|짬뽕|칼국수|삼계탕|샌드위치/.test(name)) return '완성 음식 중량';
      if (/파우더|건조|오트밀|시리얼|그래놀라|에너지바|식빵|통밀빵|베이글|크루아상|가래떡|찹쌀떡|치즈|요거트|우유|두유|통조림|버터|주스|콜라|탄산수|아메리카노|라떼|참기름|오일/.test(name)) return '제품·먹는 상태 중량';
      return '먹는 부분(가식부) 중량';
    }

    // Practical household portions (approximate edible/cooked weights).
    // They are convenience conversions to grams, not independently verified label servings.
    function foodPortionOptions(food) {
      const n=food[0];
      if (/계란 흰자/.test(n)) return [{label:'개',grams:33}];
      if (/스크램블/.test(n)) return [{label:'인분',grams:food[6]}];
      if (/계란|달걀/.test(n)) return [{label:'개',grams:50}];
      if (/흰쌀밥|현미밥|잡곡밥|보리밥|흑미밥/.test(n)) return [{label:'공기',grams:210},{label:'반 공기',grams:105}];
      if (/바나나/.test(n)) return [{label:'개',grams:100}];
      if (/사과|배|오렌지|복숭아/.test(n)) return [{label:'개',grams:150}];
      if (/귤|키위/.test(n)) return [{label:'개',grams:100}];
      if (/식빵|통밀빵|체다치즈/.test(n)) return [{label:'장',grams:/치즈/.test(n)?20:35}];
      if (/베이글/.test(n)) return [{label:'개',grams:100}];
      if (/크루아상/.test(n)) return [{label:'개',grams:60}];
      if (/우유|두유|주스|콜라|아메리카노|라떼|탄산수/.test(n)) return [{label:'컵',grams:200}];
      if (/김밥/.test(n)) return [{label:'줄',grams:250}];
      if (/피자/.test(n)) return [{label:'조각',grams:120}];
      if (/에너지바/.test(n)) return [{label:'개',grams:45}];
      if (/구운김/.test(n)) return [{label:'장',grams:2}];
      if (/아몬드|호두|땅콩|캐슈넛|오트밀|그래놀라|시리얼/.test(n)) return [{label:'회분',grams:food[6]}];
      if (/고구마|감자 삶은|옥수수 삶은/.test(n)) return [{label:'개',grams:food[6]}];
      if (/찹쌀떡|가래떡/.test(n)) return [{label:'개',grams:food[6]}];
      if (/계란찜|스크램블 에그/.test(n)) return [{label:'인분',grams:food[6]}];
      if (/찌개|국$|국물포함|제육볶음|소불고기|닭볶음탕|비빔밥|볶음밥|떡볶이|잡채|카레라이스|돈가스|치킨|햄버거|짜장면|짬뽕|칼국수|삼계탕|샌드위치|라면|우동|쌀국수/.test(n)) return [{label:'인분',grams:food[6]}];
      if (/요거트|두부|훈제오리|통조림|김치|버터|치즈|프로틴|파우더|콩 삶은|검은콩|병아리콩|브로콜리|버섯|양상추|시금치|파프리카/.test(n)) return [{label:'회분',grams:food[6]}];
      // For meat, fish, vegetables and other foods with no natural "piece",
      // present clearly measured 100g and 200g choices in the search list.
      return [];
    }

    function openMealModal(mealKey, mealLabel) {
      if (state.isLive && !state.mealReadVerified) {
        showToast('식단을 수정하려면 최신 기록을 먼저 불러와 주세요.');
        return;
      }
      const m = state.record.diet[mealKey] || { desc: '', cal: '', carb: '', prot: '', fat: '', photos: [] };
      const presets = [
        { tag: '클린식', cal: '450', carb: '40', prot: '35', fat: '10', desc: '닭가슴살 · 현미밥 · 샐러드' },
        { tag: '일반식', cal: '650', carb: '70', prot: '28', fat: '18', desc: '일반 한식 · 단백질 반찬 포함' },
        { tag: '외식', cal: '820', carb: '85', prot: '25', fat: '32', desc: '외식 메뉴 · 양 조절' },
        { tag: '단백질·간식', cal: '220', carb: '12', prot: '26', fat: '6', desc: '프로틴 쉐이크 · 견과류' }
      ];
      let foodLookup = [];
      let photoList = extractPhotoSources(m);
      let compressedPhoto = photoList[0] || '';
      let hasNewPhoto = false;
      let photoProcessing = false;
      let savingMeal = false;

      const alreadyLogged = !!(String(m.desc || '').trim() || Number(m.cal) > 0 || compressedPhoto);
      openModal(`${mealLabel} 식단 ${alreadyLogged ? '수정' : '기록'}`, `
        <div class="space-y-4">
          <div>
            <label class="tap-scale w-full py-3 px-4 rounded-2xl border-2 border-dashed ${compressedPhoto ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]' : 'border-gray-200 bg-[#F4F6F9] text-[#4B5563]'} flex items-center justify-center gap-2 text-[13px] font-bold cursor-pointer">
              <input id="meal-photo-input" type="file" accept="image/*" multiple class="hidden" />
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              <span id="photo-status-txt">${compressedPhoto ? '사진 '+photoList.length+'장 · 추가 선택' : '사진 최대 4장 첨부 (자동 압축)'}</span>
            </label>
            <img id="meal-photo-preview" ${compressedPhoto.startsWith('direct:') ? `data-directimg="${escapeHtml(compressedPhoto)}" data-directmember="${escapeHtml(state.memberName)}"` : `src="${escapeHtml(compressedPhoto)}"`} alt="식단 사진" class="${compressedPhoto ? '' : 'hidden'} mt-2 w-full h-36 object-cover rounded-2xl" />
            <div id="meal-extra-photos" class="grid grid-cols-3 gap-2">${photoList.slice(1).map((src,i)=>renderDirectOrImg(src,`식단 사진 ${i+2}`,state.memberName,'w-full h-20 object-cover rounded-xl')).join('')}</div>
            ${compressedPhoto ? '<button type="button" id="meal-delete-photo" class="mt-2 w-full py-2.5 rounded-xl bg-red-50 text-red-700 text-[12px] font-bold">사진만 삭제하기</button>' : ''}
          </div>

          <div>
            <p class="text-[12px] font-bold text-[#4B5563] mb-2">간편 입력 · 선택 후 저장 버튼을 눌러주세요</p>
            <div class="grid grid-cols-2 gap-2">
              ${presets.map((pr, idx) => `
                <button type="button" data-pr="${idx}" class="pr-btn tap-scale p-3 rounded-2xl bg-[#F4F6F9] hover:bg-[#EFF6FF] text-left">
                  <div class="flex items-center justify-between"><span class="text-[13px] font-bold text-[#111827]">${pr.tag}</span><span class="text-[11px] font-bold text-[#0F766E]">~${pr.cal}kcal</span></div>
                  <p class="text-[11px] text-[#6B7280] mt-0.5 truncate">${pr.desc}</p>
                </button>
              `).join('')}
            </div>
          </div>

          <form id="meal-form" class="pt-2 border-t border-gray-100 space-y-2.5">
            <div class="rounded-2xl border border-[#DBEAFE] bg-[#F4F8FF] p-3 space-y-2">
              <p class="text-[13px] font-bold text-[#1E3A8A]">음식 검색 · 영양 자동 입력</p>
              <input id="food-search" type="search" autocomplete="off" placeholder="닭가슴살, 계란, 밥 검색" aria-label="음식 검색" class="w-full rounded-xl bg-white px-3 py-2.5 text-[14px] border border-[#DBEAFE]" />
              <div id="food-options" class="hidden max-h-36 overflow-y-auto space-y-1" role="listbox"></div>
              <div id="food-choice" class="hidden rounded-xl bg-white p-2.5 space-y-2">
                <p id="food-choice-title" class="text-[12px] font-bold text-[#111827]"></p>
                <div class="flex flex-wrap gap-2 items-center">
                  <label for="food-unit" class="text-[12px] font-semibold text-[#475569]">단위</label>
                  <select id="food-unit" class="max-w-28 rounded-lg border border-[#CBD5E1] bg-white px-2 py-2 text-[13px]" aria-label="음식 수량 단위"><option value="g">그램(g)</option></select>
                  <label for="food-quantity" id="food-quantity-label" class="text-[12px] text-[#475569]">중량</label>
                  <input id="food-quantity" type="number" min="0.5" max="20" step="0.5" inputmode="decimal" value="1" class="hidden w-16 border rounded-lg px-2 py-2 text-[14px]" />
                  <input id="food-grams" type="number" min="1" max="2000" step="1" inputmode="decimal" value="100" class="w-20 border rounded-lg px-2 py-2 text-[14px]" />
                  <button type="button" id="food-apply" class="ml-auto bg-[#1D4ED8] text-white rounded-xl px-3 py-2 text-[12px] font-bold">추가</button>
                </div>
                <div id="food-quick-portions" class="hidden flex flex-wrap gap-1.5" aria-label="간편 수량 선택"></div>
                <p id="food-unit-note" class="text-[11px] text-[#64748B]"></p>
                <p id="food-preview" class="text-[11px] text-[#475569]" aria-live="polite"></p>
              </div>
              <div id="meal-items-panel" class="hidden rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2">
                <div class="flex items-center justify-between gap-2"><p class="text-[12px] font-bold text-[#0F172A]">담은 음식 · 개별 수정/삭제</p><p id="meal-items-count" class="text-[11px] text-[#64748B]"></p></div>
                <div id="meal-items-list" class="space-y-2"></div>
                <p id="meal-items-total" class="text-[12px] font-bold text-[#0F766E]" aria-live="polite"></p>
              </div>
              <div id="meal-recent-panel" class="hidden space-y-1">
                <p class="text-[11px] font-bold text-[#475569]">이 기기에서 최근 선택한 음식</p>
                <div id="meal-recent-list" class="flex flex-wrap gap-1.5"></div>
              </div>
              <p id="food-totals" class="hidden text-[11px] font-semibold text-[#0F766E]"></p>
              <p class="text-[10px] leading-relaxed text-[#92400E] bg-[#FFFBEB] p-2 rounded-lg">영양성분은 현재 112종 일반 추정치이며, 공식 DB 대조를 모두 완료한 값은 아닙니다. 제품 포장지와 실제 조리법을 우선하세요.</p>
              <p class="text-[10px] text-[#64748B]">개·인분·공기 단위는 대표 중량으로 환산합니다. 정확한 중량을 알면 g으로 입력할 수 있어요.</p>
              <a href="https://various.foodsafetykorea.go.kr/nutrient/" target="_blank" rel="noopener noreferrer" class="inline-block text-[11px] font-semibold text-[#1D4ED8] underline">공식 식품영양성분 검색 (식약처)</a>
            </div>

            <input id="mf-desc" value="${escapeHtml(m.desc || '')}" placeholder="먹은 메뉴를 입력하세요" class="w-full text-sm px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9]" />
            <input id="mf-cal" type="number" min="0" value="${escapeHtml(m.cal || '')}" placeholder="예상 칼로리 (kcal)" class="w-full text-sm px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9]" />
            <button type="submit" class="w-full py-3 rounded-2xl hero-navy text-white text-sm font-bold">${alreadyLogged ? '수정 내용 저장하기' : '식단 저장하기'}</button>
          </form>
          <div class="flex justify-end pt-1">
            <button type="button" id="meal-copy-yesterday" class="tap-scale inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-[11px] font-semibold text-[#475569] hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]" title="어제 같은 끼니의 메뉴와 칼로리만 입력칸에 불러옵니다. 사진은 제외됩니다.">↺ 어제 기록 불러오기</button>
          </div>
        </div>
      `);

      hydrateDirectImages(state.memberName);
      // Tab-scoped text draft; no pictures or credentials enter sessionStorage.
      const mealDraftKey = 'fit_meal_draft_v1_' + encodeURIComponent(state.memberName) + '_' + state.selectedDate + '_' + mealKey;
      const descField = document.getElementById('mf-desc');
      const calField = document.getElementById('mf-cal');
      try {
        const draft = JSON.parse(sessionStorage.getItem(mealDraftKey) || 'null');
        if (draft && typeof draft.desc === 'string' && typeof draft.cal === 'string') {
          if (descField) descField.value = draft.desc;
          if (calField) calField.value = draft.cal;
        }
      } catch {}
      const preserveMealDraft = () => {
        try { sessionStorage.setItem(mealDraftKey, JSON.stringify({ desc: descField?.value || '', cal: calField?.value || '' })); } catch {}
      };
      descField?.addEventListener('input', preserveMealDraft);
      calField?.addEventListener('input', preserveMealDraft);
      document.getElementById('meal-copy-yesterday')?.addEventListener('click', async e => {
        const btn = e.currentTarget;
        const date = shiftDateStr(state.selectedDate, -1);
        btn.disabled = true;
        btn.textContent = '어제 식단 확인 중…';
        try {
          const auth = state.trainerPassword ? {password:state.trainerPassword} : state.session ? {session:state.session} : {token:state.token};
          const res = await postRecords({action:'read',member:state.memberName,date,...auth});
          const previous = unwrapDailyRecord(res)?.diet?.[mealKey];
          if (!previous || (!String(previous.desc||'').trim() && !Number(previous.cal))) {
            showToast('어제 같은 끼니에 저장된 기록이 없어요');
          } else {
            const desc = document.getElementById('mf-desc');
            const cal = document.getElementById('mf-cal');
            if(desc) desc.value = previous.desc || '';
            if(cal) cal.value = previous.cal || '';
            invalidateAutomatic();
            selectedPreset = null;
            preserveMealDraft();
            showToast('어제 기록을 입력칸에 불러왔어요 · 저장을 눌러주세요');
          }
        } catch(err) {
          showToast('어제 식단을 불러오지 못했어요: '+(err?.code||'네트워크 확인'));
        } finally {
          btn.disabled=false;btn.textContent='↺ 어제 기록 불러오기';
        }
      });
      const photoInput = document.getElementById('meal-photo-input');
      const photoStatus = document.getElementById('photo-status-txt');
      const photoPreview = document.getElementById('meal-photo-preview');
      const deletePhotoButton = document.getElementById('meal-delete-photo');
      const submitBtn = document.querySelector('#meal-form button[type="submit"]');
      const saveLabel = submitBtn.textContent;
      const setMealControlsDisabled = disabled => {
        submitBtn.disabled = disabled;
        photoInput.disabled = disabled;
        if (deletePhotoButton) deletePhotoButton.disabled = disabled;
      };
      deletePhotoButton?.addEventListener('click', async e => {
        if (photoProcessing || savingMeal) return;
        if (!window.confirm(`${mealLabel} 사진을 삭제할까요? 식단 글과 칼로리는 유지됩니다.`)) return;
        const btn = e.currentTarget;
        savingMeal = true;
        setMealControlsDisabled(true);
        btn.textContent = '사진 삭제 중...';
        try {
          const auth = (state.appMode === 'coach' && state.trainerPassword)
            ? { password: state.trainerPassword }
            : (state.session ? { session: state.session } : { token: state.token });
          const res = await deleteMealPhoto(state.memberName, state.selectedDate, mealKey, auth);
          if (res?.status !== 'success') throw new Error(res?.code || '삭제 실패');
          // Clear the local copy and cache only after the authoritative save.
          state.record.diet[mealKey] = { ...(state.record.diet[mealKey] || {}), photos: [], photo: '' };
          if(state.record.mealReview)delete state.record.mealReview[mealKey];
          saveCachedMemberData(state.selectedDate);
          closeModal();
          renderAll();
          showToast(`${mealLabel} 사진이 삭제되었어요`);
        } catch (err) {
          btn.textContent = '사진만 삭제하기';
          showToast('사진 삭제 실패: ' + (err?.message || '네트워크 오류'));
        } finally {
          savingMeal = false;
          setMealControlsDisabled(false);
        }
      });
      photoInput.addEventListener('change', async e => {
        const files = Array.from(e.target.files || []);
        if (!files.length || photoProcessing || savingMeal) return;
        if(files.length+photoList.length>4){photoInput.value='';showToast('한 끼에 사진은 최대 4장까지 등록할 수 있어요.');return;}
        photoInput.value = '';
        photoProcessing = true;
        setMealControlsDisabled(true);
        photoStatus.textContent = '사진 최적화 중…';
        submitBtn.textContent = '사진 준비 중…';
        try {
          const prepared=[];for(const file of files)prepared.push(await compressImageFile(file));
          photoList=[...photoList,...prepared];compressedPhoto=photoList[0];
          hasNewPhoto = true;
          if(!compressedPhoto.startsWith('direct:')){delete photoPreview.dataset.directimg;delete photoPreview.dataset.hydrated;photoPreview.src = compressedPhoto;}
          document.getElementById('meal-extra-photos').innerHTML=photoList.slice(1).map((src,i)=>renderDirectOrImg(src,`식단 사진 ${i+2}`,state.memberName,'w-full h-20 object-cover rounded-xl')).join('');hydrateDirectImages();
          photoPreview.classList.remove('hidden');
          photoStatus.textContent = '사진 '+photoList.length+'장 첨부 준비 완료';
        } catch {
          photoStatus.textContent = '새 사진을 첨부하지 못했어요. 다시 선택해 주세요.';
        } finally {
          photoProcessing = false;
          setMealControlsDisabled(false);
          submitBtn.textContent = saveLabel;
        }
      });

      async function commitMealSave(updated, labelText) {
        if (savingMeal) return;
        if (!state.isLive) {
          showToast('미리보기 모드라 저장되지 않았어요. 전용 링크로 접속해 주세요!');
          return;
        }
        setMealControlsDisabled(true);
        submitBtn.textContent = '서버에 저장 중...';
        savingMeal = true;
        document.querySelectorAll('.pr-btn').forEach(btn => { btn.disabled = true; });
        const member = state.memberName, date = state.selectedDate;
        const modalForm = document.getElementById('meal-form');
        try {
          await saveMealLive(member, date, mealKey, updated, hasNewPhoto ? photoList : '');
          const stillCurrent = state.memberName === member && state.selectedDate === date;
          if (stillCurrent) {
            state.record.diet[mealKey] = updated;
            if(state.record.mealReview)delete state.record.mealReview[mealKey];
            saveCachedMemberData(date);
          }
          if (!stillCurrent || document.getElementById('meal-form') !== modalForm) {
            try { sessionStorage.removeItem(mealDraftKey); } catch {}
            showToast(labelText + ' ✓');
            return;
          }
          // Only recent generic food choices in tab-scoped storage, never member identifiers/photos.
          try {
            const previous=JSON.parse(sessionStorage.getItem(recentKey)||'[]');
            const fresh=(updated.foods||[]).filter(v=>!v.legacy && Number(v.grams)>0);
            const dedup=new Map();
            for(const v of [...fresh,...(Array.isArray(previous)?previous:[])])
              if(v && !dedup.has(v.name+'|'+v.grams))dedup.set(v.name+'|'+v.grams,v);
            sessionStorage.setItem(recentKey,JSON.stringify([...dedup.values()].slice(0,8)));
          } catch {}
          try { sessionStorage.removeItem(mealDraftKey); } catch {}
          closeModal();
          renderAll();
          showToast(labelText + ' ✓');
        } catch (err) {
          document.querySelectorAll('.pr-btn').forEach(btn => { btn.disabled = false; });
          if (document.getElementById('meal-form') === modalForm) preserveMealDraft();
          showToast('식단 저장을 완료하지 못했어요: ' + (err?.message || '네트워크를 확인해 주세요') + ' (일부 기록은 저장됐을 수 있어요)');
        } finally {
          savingMeal = false;
          setMealControlsDisabled(false);
          submitBtn.textContent = saveLabel;
        }
      }

      // Food auto-complete only fills the existing form; it never auto-saves.
      let selectedFood = null;
      let automaticNutrition = null;
      const foodSearch = document.getElementById('food-search');
      const foodOptions = document.getElementById('food-options');
      const foodChoice = document.getElementById('food-choice');
      const foodGrams = document.getElementById('food-grams');
      const foodUnit = document.getElementById('food-unit');
      const foodQuantity = document.getElementById('food-quantity');
      const foodQtyLabel = document.getElementById('food-quantity-label');
      const foodUnitNote = document.getElementById('food-unit-note');
      const foodQuickPortions = document.getElementById('food-quick-portions');
      let foodPortions = [];
      const selectedAmount = () => {
        const index=Number(foodUnit.value);
        if(foodUnit.value==='g') return {grams:Number(foodGrams.value),display:''};
        const p=foodPortions[index],q=Number(foodQuantity.value);
        if(!p || !Number.isFinite(q) || q<0.5 || q>20) return {grams:NaN,display:''};
        return {grams:Math.round(p.grams*q*10)/10,display:q+p.label};
      };
      const refreshFoodUnit = () => {
        const useGrams=foodUnit.value==='g';
        foodGrams.classList.toggle('hidden',!useGrams);
        foodQuantity.classList.toggle('hidden',useGrams);
        foodQtyLabel.textContent=useGrams?'중량':'수량';
        const index=Number(foodUnit.value),p=foodPortions[index];
        foodUnitNote.textContent=useGrams?'정확한 중량을 아는 경우에만 입력해 주세요.':p?'일반적인 1'+p.label+' 기준으로 자동 계산돼요. 실제 양에 따라 달라질 수 있어요.':'';
        foodQuickPortions.replaceChildren();
        foodQuickPortions.classList.toggle('hidden',useGrams || !p);
        if (!useGrams && p) {
          for (const qty of [1,2,3]) {
            const button=document.createElement('button');
            button.type='button';
            button.className='tap-scale rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-[12px] font-bold text-[#1D4ED8]';
            button.textContent=qty+p.label;
            button.setAttribute('aria-label',qty+p.label+' 선택');
            button.addEventListener('click',()=>{
              foodQuantity.value=String(qty);
              refreshFoodUnit();
            });
            if (Number(foodQuantity.value)===qty) {
              button.className='tap-scale rounded-full bg-[#1D4ED8] px-3 py-2 text-[12px] font-bold text-white';
              button.setAttribute('aria-pressed','true');
            }
            foodQuickPortions.appendChild(button);
          }
        }
        previewFood();
      };
      const foodPreview = document.getElementById('food-preview');
      const foodTotals = document.getElementById('food-totals');
      const foodValues = (food, grams) => {
        const ratio = grams / 100;
        return {kcal:Math.round(food[2]*ratio),carb:Math.round(food[3]*ratio*10)/10,
          prot:Math.round(food[4]*ratio*10)/10,fat:Math.round(food[5]*ratio*10)/10};
      };
      // New food items are stored alongside legacy desc/cal for backward compatibility.
      const savedItems=Array.isArray(m.foods)?m.foods.filter(v=>v && typeof v.name==='string' && v.name.length<=200).slice(0,24):[];
      const foodEntries=savedItems.length?savedItems.map(v=>({...v})):
        (String(m.desc||'').trim() || Number(m.cal)>0 ? [{
          name:String(m.desc||'기존 식단 기록'),legacy:true,grams:0,display:'',
          kcal:Number(m.cal)||0,carb:Number(m.carb)||0,prot:Number(m.prot)||0,fat:Number(m.fat)||0
        }]:[]);
      const recentKey='fit_food_recent_session_v1_'+encodeURIComponent(state.memberName);
      const recentFoodPanel=document.getElementById('meal-recent-panel');
      const recentFoodList=document.getElementById('meal-recent-list');
      const itemsPanel=document.getElementById('meal-items-panel');
      const itemsList=document.getElementById('meal-items-list');
      const itemsCount=document.getElementById('meal-items-count');
      const itemsTotal=document.getElementById('meal-items-total');
      let foodItemsChanged=false;
      const recomputeItems=()=>{
        const total=foodEntries.reduce((a,v)=>({
          kcal:a.kcal+(Number(v.kcal)||0),carb:a.carb+(Number(v.carb)||0),
          prot:a.prot+(Number(v.prot)||0),fat:a.fat+(Number(v.fat)||0)
        }),{kcal:0,carb:0,prot:0,fat:0});
        const rounded={carb:Math.round(total.carb*10)/10,prot:Math.round(total.prot*10)/10,fat:Math.round(total.fat*10)/10};
        automaticNutrition=foodEntries.length?rounded:null;
        descField.value=foodEntries.map(v=>v.name+' '+(v.display|| (v.grams?v.grams+'g':''))).join(' + ').trim();
        calField.value=foodEntries.length?String(Math.round(total.kcal)):'';
        foodTotals.classList.toggle('hidden',!foodEntries.length);
        foodTotals.textContent='합계 약 '+Math.round(total.kcal)+'kcal · 탄 '+rounded.carb+'g / 단 '+rounded.prot+'g / 지 '+rounded.fat+'g';
        preserveMealDraft();
        return total;
      };
      const redrawItems=()=>{
        itemsPanel.classList.toggle('hidden',!foodEntries.length);
        itemsList.replaceChildren();
        itemsCount.textContent=foodEntries.length+'개';
        const totals=foodEntries.reduce((a,v)=>({
          kcal:a.kcal+(Number(v.kcal)||0),prot:a.prot+(Number(v.prot)||0)
        }),{kcal:0,prot:0});
        itemsTotal.textContent='총 '+Math.round(totals.kcal)+'kcal · 단백질 '+Math.round(totals.prot*10)/10+'g';
        foodEntries.forEach((v,i)=>{
          const row=document.createElement('div');
          row.className='flex items-center gap-2 rounded-xl bg-[#F8FAFC] p-2';
          const body=document.createElement('div');body.className='min-w-0 flex-1';
          const name=document.createElement('p');name.className='text-[12px] font-bold text-[#111827] break-words';name.textContent=v.name;
          const details=document.createElement('p');details.className='text-[11px] text-[#64748B]';details.textContent=(v.display|| (v.grams?v.grams+'g':''))+' · '+Math.round(Number(v.kcal)||0)+'kcal / 단 '+(Number(v.prot)||0).toFixed(1)+'g';
          body.append(name,details);row.appendChild(body);
          if(!v.legacy){
            const unit=v.unitLabel || 'g';
            const controls=document.createElement('div');
            controls.className='shrink-0 flex flex-col items-end gap-1.5';
            const edit=document.createElement('button');edit.type='button';edit.textContent='양 수정';
            edit.setAttribute('aria-expanded','false');
            edit.className='rounded-lg border border-[#BFDBFE] px-2 py-1.5 text-[11px] font-bold text-[#1D4ED8]';
            const editBox=document.createElement('div');editBox.className='hidden flex items-center gap-1';
            const qtyInput=document.createElement('input');qtyInput.type='number';
            qtyInput.inputMode='decimal';qtyInput.min='0.5';qtyInput.max='2000';
            qtyInput.step=unit==='g'?'1':'0.5';
            qtyInput.className='w-16 rounded-md border border-[#CBD5E1] bg-white px-1.5 py-1.5 text-[12px]';
            qtyInput.value=String(Number(v.qty)||Number(v.grams)||100);
            qtyInput.setAttribute('aria-label',v.name+' 새 수량');
            const suffix=document.createElement('span');suffix.className='text-[11px] text-[#64748B]';suffix.textContent=unit;
            const apply=document.createElement('button');apply.type='button';apply.textContent='적용';
            apply.className='rounded-lg bg-[#1D4ED8] px-2 py-1.5 text-[11px] font-bold text-white';
            edit.addEventListener('click',()=>{
              const expanded=editBox.classList.toggle('hidden')===false;
              edit.setAttribute('aria-expanded',String(expanded));
              if(expanded)qtyInput.focus();
            });
            apply.addEventListener('click',()=>{
              const quantity=Number(qtyInput.value);
              const grams=unit==='g'?quantity:quantity*Number(v.unitGrams);
              if(!(quantity>0 && grams>0 && grams<=2000 && Number.isFinite(grams))){showToast('올바른 수량을 입력해 주세요');return;}
              const source=foodLookup.find(f=>f[0]===v.name);
              if(!source){showToast('영양정보를 찾을 수 없어 수정하지 못했어요');return;}
              const next=foodValues(source,grams);
              Object.assign(v,next,{grams,qty:quantity,display:unit==='g'?'':quantity+unit});
              foodItemsChanged=true;recomputeItems();redrawItems();
            });
            editBox.append(qtyInput,suffix,apply);controls.append(edit,editBox);row.appendChild(controls);
          }
          const del=document.createElement('button');del.type='button';del.textContent='삭제';
          del.setAttribute('aria-label',v.name+' 삭제');
          del.className='shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold text-[#B91C1C]';
          del.addEventListener('click',()=>{
            foodEntries.splice(i,1);foodItemsChanged=true;recomputeItems();redrawItems();
          });
          row.appendChild(del);itemsList.appendChild(row);
        });
      };
      const renderRecentFoods=()=>{
        recentFoodList.replaceChildren();
        let list=[];try{list=JSON.parse(sessionStorage.getItem(recentKey)||'[]')}catch{}
        if(!Array.isArray(list))list=[];
        list=list.filter(v=>v && foodLookup.some(f=>f[0]===v.name) && Number(v.grams)>0).slice(0,5);
        recentFoodPanel.classList.toggle('hidden',!list.length);
        for(const v of list){
          const b=document.createElement('button');b.type='button';
          b.className='rounded-full bg-[#EFF6FF] px-3 py-1.5 text-[11px] font-semibold text-[#1D4ED8]';
          b.textContent=v.name+' '+(v.display||v.grams+'g');
          b.addEventListener('click',()=>{
            const source=foodLookup.find(f=>f[0]===v.name);
            if(!source)return;
            if(foodEntries.length>=24){showToast('한 끼에 최대 24개까지 추가할 수 있어요');return;}
            const values=foodValues(source,Number(v.grams));
            foodEntries.push({name:v.name,grams:Number(v.grams),display:v.display||'',
              unitLabel:v.unitLabel||'g',unitGrams:Number(v.unitGrams)||1,qty:Number(v.qty)||Number(v.grams),...values});
            foodItemsChanged=true;recomputeItems();redrawItems();
          });recentFoodList.appendChild(b);
        }
      };
      redrawItems();renderRecentFoods();

      const previewFood = () => {
        if (!selectedFood) return;
        const {grams,display}=selectedAmount();
        if (!(grams > 0 && grams <= 2000)) {foodPreview.textContent='중량 1~2000g 또는 수량 0.5~20 사이로 입력해 주세요';return;}
        const n=foodValues(selectedFood,grams);
        foodPreview.innerHTML='<div class="rounded-lg border border-[#E2E8F0] overflow-hidden"><div class="bg-[#F1F5F9] px-2 py-1 text-[11px] font-bold text-[#334155]">예상 영양성분표 · '+(display?display:grams+'g')+'</div><div class="grid grid-cols-4 divide-x divide-[#E2E8F0] text-center"><div class="p-1.5"><b class="block text-[#111827]">'+n.kcal+'</b>kcal</div><div class="p-1.5"><b class="block text-[#111827]">'+n.carb+'g</b>탄수화물</div><div class="p-1.5"><b class="block text-[#111827]">'+n.prot+'g</b>단백질</div><div class="p-1.5"><b class="block text-[#111827]">'+n.fat+'g</b>지방</div></div></div>';
      };
      const updateFoodOptions = () => {
        const term=foodSearch.value.trim().toLowerCase().replace(/\s+/g,'');
        foodOptions.replaceChildren();
        if(!term){foodOptions.classList.add('hidden');return;}
        const matches=foodLookup.filter(f=>(f[0]+' '+f[1]).toLowerCase().replace(/\s+/g,'').includes(term)).slice(0,7);
        // Show each common portion as its own initial search option.
        // Example: boiled egg 1개, boiled egg 2개, fried egg 1개.
        for(const food of matches){
          const portions=foodPortionOptions(food);
          const variants=portions.length
            ? [{index:0,qty:1}, {index:0,qty:2}]
            : [{index:-1,qty:100}, {index:-1,qty:200}];
          for(const variant of variants){
            const p=variant.index>=0?portions[variant.index]:null;
            const grams=p?p.grams*variant.qty:variant.qty;
            const kcal=Math.round(food[2]*grams/100);
            const protein=Math.round(food[4]*grams/10)/10;
            const btn=document.createElement('button');
            btn.type='button';
            btn.setAttribute('role','option');
            btn.className='block w-full text-left rounded-xl bg-white px-3 py-2 text-[12px] text-[#111827] hover:bg-[#EFF6FF]';
            btn.textContent=food[0]+' · '+(p?variant.qty+p.label:grams+'g')+' · 약 '+kcal+'kcal / 단백질 '+protein+'g';
            btn.addEventListener('click',()=>{
              selectedFood=food;
              foodPortions=portions;
              foodUnit.replaceChildren();
              foodPortions.forEach((portion,i)=>{
                const o=document.createElement('option');
                o.value=String(i);
                o.textContent='1'+portion.label;
                foodUnit.appendChild(o);
              });
              const gramsOption=document.createElement('option');
              gramsOption.value='g';
              gramsOption.textContent='직접 g 입력';
              foodUnit.appendChild(gramsOption);
              foodUnit.value=p?String(variant.index):'g';
              foodQuantity.value=p?String(variant.qty):'1';
              foodGrams.value=String(grams);
              document.getElementById('food-choice-title').textContent=food[0]+' · '+foodWeightBasis(food);
              foodChoice.classList.remove('hidden');
              foodOptions.classList.add('hidden');
              refreshFoodUnit();
            });
            foodOptions.appendChild(btn);
          }
        }
        if(!matches.length){
          const msg=document.createElement('p');msg.className='p-2 text-[11px] text-[#64748B]';
          msg.textContent='해당 음식은 없어요. 아래 입력칸에 직접 기록해 주세요.';
          foodOptions.appendChild(msg);
        }
        foodOptions.classList.remove('hidden');
      };
      foodSearch?.addEventListener('input', updateFoodOptions);
      loadFoodCatalog().then(foods => {
        if (!foodSearch?.isConnected) return;
        foodLookup = foods;
        renderRecentFoods();
        if (foodSearch.value.trim()) updateFoodOptions();
      }).catch(() => {});
      foodGrams?.addEventListener('input',previewFood);
      foodQuantity?.addEventListener('input',refreshFoodUnit);
      foodUnit?.addEventListener('change',refreshFoodUnit);
      const invalidateAutomatic = () => {
        if(foodEntries.length){foodEntries.length=0;foodItemsChanged=true;redrawItems();}
        automaticNutrition=null; foodTotals.classList.add('hidden');
      };
      descField?.addEventListener('input',invalidateAutomatic);
      calField?.addEventListener('input',invalidateAutomatic);
      document.getElementById('food-apply')?.addEventListener('click',()=>{
        const {grams,display}=selectedAmount();
        if(!selectedFood || !(grams>0 && grams<=2000)){showToast('중량 또는 수량을 확인해 주세요');return;}
        const n=foodValues(selectedFood,grams);
        if(foodEntries.length>=24){showToast('한 끼에 최대 24개까지 추가할 수 있어요');return;}
        foodEntries.push({name:selectedFood[0],grams,display,unitLabel:display?display.replace(/^[0-9.]+/,''):'g',
          unitGrams:display ? grams/Number(foodQuantity.value) : 1,
          qty:display?Number(foodQuantity.value):grams,...n});
        foodItemsChanged=true;recomputeItems();redrawItems();
        foodSearch.value='';foodOptions.classList.add('hidden');foodChoice.classList.add('hidden');selectedFood=null;
        showToast('자동 입력했어요 · 확인 후 저장해 주세요');
      });

      let selectedPreset = null;
      document.querySelectorAll('.pr-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const pr = presets[Number(btn.dataset.pr)];
          if (!pr) return;
          automaticNutrition = null;
          foodEntries.length = 0;
          foodItemsChanged=true;redrawItems();
          foodTotals.classList.add('hidden');
          selectedPreset = pr;
          if (descField) descField.value = '[' + pr.tag + '] ' + pr.desc;
          if (calField) calField.value = pr.cal;
          preserveMealDraft();
          showToast('입력칸에 적용했어요 · 확인 후 저장해 주세요');
          document.getElementById('meal-form')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      });

      document.getElementById('meal-form').addEventListener('submit', e => {
        e.preventDefault();
        if (photoProcessing || savingMeal) return;
        const desc = document.getElementById('mf-desc').value.trim();
        const cal = document.getElementById('mf-cal').value.trim();
        if (!desc && !cal && !compressedPhoto && !foodItemsChanged) {
          showToast('메뉴, 칼로리 또는 사진 중 하나를 입력해 주세요');
          return;
        }
        const presetMatches = selectedPreset && desc === '[' + selectedPreset.tag + '] ' + selectedPreset.desc && cal === selectedPreset.cal;
        const changedManually = desc !== String(m.desc || '') || cal !== String(m.cal || '');
        const updated = { ...m, desc: desc || (compressedPhoto?'사진 기록':''), cal,
          ...(foodItemsChanged?{foods:foodEntries.map(v=>({...v}))}:{}),
          ...(automaticNutrition || (presetMatches ? {carb:selectedPreset.carb, prot:selectedPreset.prot, fat:selectedPreset.fat} : (changedManually ? {carb:'',prot:'',fat:''} : {}))),
          ...(compressedPhoto ? { photos: photoList } : {}) };
        commitMealSave(updated, `${mealLabel} 식단 저장 완료`);
      });
    }

    const EXERCISE_MUSCLE_LABELS = {
      abs: '복직근',
      obliques: '복사근',
      chest: '대흉근',
      frontDelts: '전면 삼각근',
      sideDelts: '측면 삼각근',
      rearDelts: '후면 삼각근',
      biceps: '상완이두근',
      triceps: '상완삼두근',
      forearms: '전완근',
      lats: '광배근',
      traps: '승모근',
      lowerback: '척추기립근',
      glutes: '대둔근',
      hipFlexors: '고관절 굴곡근',
      quads: '대퇴사두근',
      hamstrings: '햄스트링',
      calves: '종아리 근육'
    };
    const EXERCISE_MUSCLE_COLORS = { primary: '#2563EB', secondary: '#0D9488' };

    // Specific variations go before their broader movement patterns.
    const EXERCISE_PROFILES = [
      {
        pattern: /레그프레스|legpress/,
        primary: ['quads', 'glutes'],
        secondary: ['calves'],
        cue: '발 전체로 발판을 밀고, 골반이 등받이에서 말리기 전까지만 내려오세요.'
      },
      {
        pattern: /레그(?:익스텐션|익스텐숀|엑스텐션)|legextension/,
        primary: ['quads'],
        secondary: []
      },
      {
        pattern: /레그(?:컬|컬링)|legcurl/,
        primary: ['hamstrings'],
        secondary: ['calves']
      },
      {
        pattern: /카프(?:레이즈)?|calfraise/,
        primary: ['calves'],
        secondary: []
      },
      {
        pattern: /불가리안스플릿|스플릿스쿼트|런지|스텝업|splitsquat|lunge|stepup/,
        primary: ['quads', 'glutes'],
        secondary: ['obliques', 'calves'],
        cue: '앞발 전체로 바닥을 디디고 무릎이 발끝과 같은 방향으로 움직이게 해 주세요.'
      },
      {
        pattern: /스쿼트|squat/,
        primary: ['quads', 'glutes'],
        secondary: ['abs', 'lowerback', 'calves'],
        cue: '발바닥 전체로 바닥을 디디고 무릎과 발끝 방향을 맞춰 주세요.'
      },
      {
        pattern: /힙[쓰스]러스트|힙브리[지쥐]|글루트브리지|hipthrust|glutebridge/,
        primary: ['glutes'],
        secondary: ['hamstrings'],
        cue: '허리를 꺾지 않고 엉덩이에 힘을 주며 골반을 들어 올려 주세요.'
      },
      {
        pattern: /(?:루마니안|로마니안|스티프|스티프레그)데드|romaniandeadlift|stiffleg(?:ged)?deadlift|^rdl$/,
        primary: ['hamstrings', 'glutes'],
        secondary: ['lowerback', 'forearms'],
        cue: '무릎을 살짝 굽힌 채 고관절을 뒤로 접고, 중량은 몸 가까이 유지하세요.'
      },
      {
        pattern: /데드리프트|deadlift|^데드$/,
        primary: ['glutes', 'quads', 'hamstrings'],
        secondary: ['lowerback', 'traps', 'forearms'],
        cue: '몸통에 힘을 준 상태로 중량을 몸 가까이 두고 바닥을 밀어 일어나세요.'
      },
      {
        pattern: /스트레이트암풀다운|암풀다운|straightarmpulldown/,
        primary: ['lats'],
        secondary: ['rearDelts']
      },
      {
        pattern: /[랫렛]풀(?:다운)?|풀다운|풀업|친업|(?:lat)?pulldown|pullup|chinup/,
        primary: ['lats'],
        secondary: ['biceps', 'traps', 'forearms'],
        cue: '몸통을 크게 젖히지 않고 팔꿈치를 아래로 당겨 주세요.'
      },
      {
        pattern: /(?:업라이트로우|uprightrow)/,
        primary: ['sideDelts', 'traps'],
        secondary: ['biceps']
      },
      {
        pattern: /^(?:(?:[가-힣]+)?로우(?:머신)?|[a-z]*row(?:machine)?)$/,
        primary: ['lats', 'traps'],
        secondary: ['rearDelts', 'biceps', 'forearms'],
        cue: '몸통을 안정적으로 유지하면서 팔꿈치를 몸통 뒤쪽으로 당겨 주세요.'
      },
      {
        pattern: /페이스풀|리버스(?:펙덱|플라이)|facepull|reverse(?:fly|pecdeck)/,
        primary: ['rearDelts'],
        secondary: ['traps']
      },
      {
        pattern: /(?:레터럴|래터럴)레이즈|사이드레이즈|사레레|lateralraise/,
        primary: ['sideDelts'],
        secondary: ['traps']
      },
      {
        pattern: /숄더프레스|오버헤드프레스|밀리터리프레스|아놀드프레스|(?:shoulder|overhead|military|arnold)press|^ohp$/,
        primary: ['frontDelts', 'sideDelts'],
        secondary: ['triceps', 'traps']
      },
      {
        pattern: /^벤치$|벤치프레스|체스트프레스|푸[쉬시]업|벤치밀기|benchpress|chestpress|pushup/,
        primary: ['chest'],
        secondary: ['frontDelts', 'triceps']
      },
      {
        pattern: /펙덱플라이|체스트플라이|덤벨플라이|케이블플라이|(?:chest|dumbbell|cable)fly|pecdeck/,
        primary: ['chest'],
        secondary: ['frontDelts']
      },
      {
        pattern: /딥스|^dips?$/,
        primary: ['triceps', 'chest'],
        secondary: ['frontDelts']
      },
      {
        pattern: /(?:바이셉스|이두|덤벨|바벨|해머|케이블|프리처)컬|(?:biceps|dumbbell|barbell|hammer|cable|preacher)curl/,
        primary: ['biceps'],
        secondary: ['forearms']
      },
      {
        pattern: /푸[쉬시]다운|(?:트라이셉스|삼두|라잉트라이셉스)익스텐션|pushdown|tricepsextension/,
        primary: ['triceps'],
        secondary: []
      },
      {
        pattern: /데드버그|deadbug/,
        primary: ['abs', 'obliques'],
        secondary: [],
        cue: '갈비뼈와 골반 위치를 유지하면서 팔과 다리를 천천히 뻗어 주세요.'
      },
      {
        pattern: /사이드플랭크|sideplank/,
        primary: ['obliques'],
        secondary: ['abs']
      },
      {
        pattern: /플랭크|plank/,
        primary: ['abs', 'obliques'],
        secondary: ['glutes']
      },
      {
        pattern: /레그레이즈|legraise/,
        primary: ['hipFlexors'],
        secondary: ['abs']
      },
      {
        pattern: /크런치|crunch/,
        primary: ['abs'],
        secondary: ['obliques']
      }
    ];

    function getExerciseProfile(title) {
      const name = String(title || '').normalize('NFKC').toLowerCase().replace(/[\s_\-()[\]]/g, '');
      return EXERCISE_PROFILES.find(({ pattern }) => pattern.test(name)) || null;
    }

    function buildAnatomicalBodyMap(profile) {
      const fillFor = m => {
        if (profile.primary.includes(m)) return EXERCISE_MUSCLE_COLORS.primary;
        if (profile.secondary.includes(m)) return EXERCISE_MUSCLE_COLORS.secondary;
        return '#DCE3EE';
      };
      return `
        <div class="grid grid-cols-2 gap-3 items-center">
          <!-- FRONT VIEW -->
          <div class="flex flex-col items-center">
            <svg viewBox="0 0 140 240" class="w-full max-w-[126px] h-auto" fill="none">
              <!-- Head & Neck -->
              <circle cx="70" cy="22" r="13" fill="#CBD5E1"/>
              <rect x="64" y="34" width="12" height="9" rx="4" fill="#CBD5E1"/>
              <!-- Traps (front) -->
              <path d="M52 44 L64 39 L76 39 L88 44 L80 51 L60 51 Z" fill="${fillFor('traps')}"/>
              <!-- Shoulders / Delts -->
              <ellipse cx="43" cy="54" rx="10" ry="11" fill="${fillFor('frontDelts')}"/>
              <ellipse cx="97" cy="54" rx="10" ry="11" fill="${fillFor('frontDelts')}"/>
              <!-- Chest / Pecs -->
              <path d="M51 48 Q70 46 89 48 L86 71 Q70 74 54 71 Z" fill="${fillFor('chest')}"/>
              <!-- Abs / Core -->
              <rect x="57" y="73" width="26" height="36" rx="7" fill="${fillFor('abs')}"/>
              <line x1="70" y1="75" x2="70" y2="107" stroke="#F8FAFC" stroke-width="1.5"/>
              <line x1="59" y1="85" x2="81" y2="85" stroke="#F8FAFC" stroke-width="1.3"/>
              <line x1="59" y1="96" x2="81" y2="96" stroke="#F8FAFC" stroke-width="1.3"/>
              <!-- Obliques -->
              <path d="M51 74 L56 74 L56 106 L49 102 Z" fill="${fillFor('obliques')}"/>
              <path d="M84 74 L89 74 L91 102 L84 106 Z" fill="${fillFor('obliques')}"/>
              <!-- Arms -->
              <rect x="33" y="64" width="11" height="27" rx="5.5" fill="${fillFor('biceps')}"/>
              <rect x="96" y="64" width="11" height="27" rx="5.5" fill="${fillFor('biceps')}"/>
              <rect x="31" y="93" width="10" height="27" rx="5" fill="${fillFor('forearms')}"/>
              <rect x="99" y="93" width="10" height="27" rx="5" fill="${fillFor('forearms')}"/>
              <!-- Pelvis -->
              <path d="M50 110 L90 110 L86 124 L54 124 Z" fill="#CBD5E1"/>
              <path d="M52 111 L68 115 L57 123 L54 123 Z" fill="${fillFor('hipFlexors')}"/>
              <path d="M88 111 L72 115 L83 123 L86 123 Z" fill="${fillFor('hipFlexors')}"/>
              <!-- Quads -->
              <path d="M51 124 L68 124 L66 172 L52 172 Z" fill="${fillFor('quads')}"/>
              <path d="M72 124 L89 124 L88 172 L74 172 Z" fill="${fillFor('quads')}"/>
              <!-- Shins -->
              <path d="M53 176 L65 176 L63 218 L55 218 Z" fill="#DCE3EE"/>
              <path d="M75 176 L87 176 L85 218 L77 218 Z" fill="#DCE3EE"/>
              <path d="M37 45 Q29 49 33 61 L38 62 Q34 53 43 45 Z" fill="${fillFor('sideDelts')}"/>
              <path d="M103 45 Q111 49 107 61 L102 62 Q106 53 97 45 Z" fill="${fillFor('sideDelts')}"/>
            </svg>
            <span class="text-[10px] font-extrabold tracking-wider text-[#64748B] mt-1">FRONT</span>
          </div>

          <!-- BACK VIEW -->
          <div class="flex flex-col items-center">
            <svg viewBox="0 0 140 240" class="w-full max-w-[126px] h-auto" fill="none">
              <!-- Head & Neck -->
              <circle cx="70" cy="22" r="13" fill="#CBD5E1"/>
              <rect x="64" y="34" width="12" height="9" rx="4" fill="#CBD5E1"/>
              <!-- Traps -->
              <path d="M51 44 L70 38 L89 44 L78 68 L62 68 Z" fill="${fillFor('traps')}"/>
              <!-- Rear Delts -->
              <ellipse cx="43" cy="54" rx="10" ry="11" fill="${fillFor('rearDelts')}"/>
              <ellipse cx="97" cy="54" rx="10" ry="11" fill="${fillFor('rearDelts')}"/>
              <!-- Lats -->
              <path d="M49 58 L61 67 L61 95 L51 88 Z" fill="${fillFor('lats')}"/>
              <path d="M91 58 L79 67 L79 95 L89 88 Z" fill="${fillFor('lats')}"/>
              <!-- Lower Back -->
              <rect x="61" y="69" width="18" height="34" rx="6" fill="${fillFor('lowerback')}"/>
              <!-- Triceps & Forearms -->
              <rect x="33" y="64" width="11" height="27" rx="5.5" fill="${fillFor('triceps')}"/>
              <rect x="96" y="64" width="11" height="27" rx="5.5" fill="${fillFor('triceps')}"/>
              <rect x="31" y="93" width="10" height="27" rx="5" fill="${fillFor('forearms')}"/>
              <rect x="99" y="93" width="10" height="27" rx="5" fill="${fillFor('forearms')}"/>
              <!-- Glutes -->
              <ellipse cx="60" cy="116" rx="11" ry="13" fill="${fillFor('glutes')}"/>
              <ellipse cx="80" cy="116" rx="11" ry="13" fill="${fillFor('glutes')}"/>
              <!-- Hamstrings -->
              <path d="M51 129 L68 129 L66 172 L52 172 Z" fill="${fillFor('hamstrings')}"/>
              <path d="M72 129 L89 129 L88 172 L74 172 Z" fill="${fillFor('hamstrings')}"/>
              <!-- Calves -->
              <path d="M52 176 L66 176 L63 218 L55 218 Z" fill="${fillFor('calves')}"/>
              <path d="M74 176 L88 176 L85 218 L77 218 Z" fill="${fillFor('calves')}"/>
              <path d="M37 45 Q29 49 33 61 L38 62 Q34 53 43 45 Z" fill="${fillFor('sideDelts')}"/>
              <path d="M103 45 Q111 49 107 61 L102 62 Q106 53 97 45 Z" fill="${fillFor('sideDelts')}"/>
            </svg>
            <span class="text-[10px] font-extrabold tracking-wider text-[#64748B] mt-1">BACK</span>
          </div>
        </div>
      `;
    }

    function buildVideoPlayerHtml(videoUrl) {
      const u = String(videoUrl || '').trim();
      if (!u) return '';
      const ytMatch = u.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
      if (ytMatch) {
        return `
          <div class="rounded-[20px] overflow-hidden bg-black aspect-video shadow-sm">
            <iframe src="https://www.youtube.com/embed/${ytMatch[1]}?playsinline=1&rel=0" class="w-full h-full" frameborder="0" referrerpolicy="origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
          </div>
        `;
      }
      return `
        <div class="rounded-[20px] overflow-hidden bg-black shadow-sm">
          <video src="${escapeHtml(u)}" controls autoplay muted playsinline preload="auto" class="w-full max-h-56 object-contain"></video>
        </div>
      `;
    }

    // PT video references are supplied by the authenticated, date-scoped insights response.
    // Never infer that a self-uploaded clip or an arbitrary exercise-library clip was a PT lesson.
    const EXERCISE_VIDEO_ALIASES = [
        ['스쿼트','백스쿼트','바벨스쿼트','바벨백스쿼트','squat','backsquat','barbellsquat','barbellbacksquat'],
        ['프론트스쿼트','바벨프론트스쿼트','frontsquat','barbellfrontsquat'],
        ['고블릿스쿼트','gobletsquat'],
        ['스미스스쿼트','스미스머신스쿼트','smithsquat','smithmachinesquat'],
        ['핵스쿼트','hack스쿼트','hacksquat'],
        ['벤치프레스','바벨벤치프레스','플랫벤치프레스','플랫바벨벤치프레스','benchpress','barbellbenchpress','flatbenchpress','flatbarbellbenchpress'],
        ['랫풀다운','렛풀다운','랫풀','렛풀','latpulldown'],
        ['푸쉬업','푸시업','pushup','pressup'],
        ['힙쓰러스트','힙스러스트','hipthrust'],
        ['루마니안데드리프트','루마니안데드','romaniandeadlift','rdl'],
        ['사이드레터럴레이즈','사이드래터럴레이즈','측면레터럴레이즈','sidelateralraise','lateralraise']
    ];

    function getHomeworkPtGuides(name, date, insights) {
      if (insights?.scheduleAsOf !== date) return [];
      const exact = value => String(value || '').trim().toLowerCase().replace(/\s+/g, '');
      const aliasKey = value => exact(value).normalize('NFKC').replace(/[\s_-]+/g, '');
      // Only explicit equivalent names are interchangeable. Never use substring/fuzzy
      // matches: front, goblet, smith, hack, unilateral and other distinct variants
      // must not silently receive a back-squat clip.
      const key = exact(name);
      if (!key) return [];
      const group = EXERCISE_VIDEO_ALIASES.find(names => names.includes(aliasKey(name)));
      const matches = Object.entries(insights.ptVideoGuides || {})
        .filter(([candidate]) => candidate === key || (group && group.includes(aliasKey(candidate))))
        .flatMap(([, guides]) => Array.isArray(guides) ? guides : [])
        .filter(g => g && /^\d{4}-\d{2}-\d{2}$/.test(g.date) && g.date < date && (g.videoId || g.videoUrl))
        .sort((a,b) => b.date.localeCompare(a.date));
      const seen = new Set();
      return matches.filter(g => {
        const identity = g.videoId || g.videoUrl;
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      }).slice(0,8);
    }

    async function openFormGuideModal(title, note, videoUrl, videoId, exerciseName = title, ptGuides = [], selectedGuide = -1, homeworkNote = note) {
      const profile = getExerciseProfile(exerciseName);
      const muscleLabel = muscles => muscles.map(muscle => EXERCISE_MUSCLE_LABELS[muscle]).join(' · ');
      const resolvedUrl = String(videoId || '').startsWith('direct:') ? '' : String(videoUrl || '').trim();
      openModal(`자극 근육 · 자세 가이드`, `
        <div class="space-y-4">
          ${ptGuides.length ? `<div class="rounded-2xl bg-[#EFF6FF] p-3 space-y-2"><label for="fg-pt-guide" class="block text-[12px] font-bold text-[#1D4ED8]">지난 PT 수업 영상</label><select id="fg-pt-guide" class="w-full rounded-xl bg-white p-2.5 text-[13px] font-bold">${selectedGuide < 0 ? '<option selected disabled value="-1">현재 연결된 영상</option>' : ''}${ptGuides.map((g,i)=>`<option value="${i}" ${i===selectedGuide?'selected':''}>${escapeHtml(g.date)} PT 수업${i===0?' · 최근':''}</option>`).join('')}</select></div>` : ''}
          <div id="fg-video-slot">${(resolvedUrl || videoId) ? '<div class="p-4 rounded-2xl bg-[#F4F6F9] text-center text-[12px] font-bold text-[#1D4ED8]">🎬 영상을 불러오는 중...</div>' : ''}</div>
          <div class="p-4 rounded-[24px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
              <span class="text-[#111827] text-[13px] font-extrabold">${escapeHtml(title)}</span>
              ${profile ? `<div class="flex shrink-0 items-center gap-3">
                <span class="flex items-center gap-1 text-[#2563EB]"><span class="w-2.5 h-2.5 rounded-full" style="background:${EXERCISE_MUSCLE_COLORS.primary}"></span>주동근</span>
                <span class="flex items-center gap-1 text-[#0F766E]"><span class="w-2.5 h-2.5 rounded-full" style="background:${EXERCISE_MUSCLE_COLORS.secondary}"></span>보조근</span>
              </div>` : ''}
            </div>
            ${profile ? `
            ${buildAnatomicalBodyMap(profile)}
            <div class="grid grid-cols-2 gap-2 pt-1">
              <div class="p-2.5 rounded-xl bg-white border border-[#E2E8F0]">
                <span class="text-[10px] font-bold text-[#2563EB] block">주동근</span>
                <span class="text-[12px] font-extrabold text-[#111827]">${muscleLabel(profile.primary)}</span>
              </div>
              <div class="p-2.5 rounded-xl bg-white border border-[#E2E8F0]">
                <span class="text-[10px] font-bold text-[#0F766E] block">보조근</span>
                <span class="text-[12px] font-extrabold text-[#111827]">${muscleLabel(profile.secondary) || '—'}</span>
              </div>
            </div>` : '<p class="text-[13px] text-[#475569]">이 종목의 근육 정보는 아직 등록되지 않았어요.</p>'}
          </div>

          <div class="p-4 rounded-2xl bg-[#EFF6FF]">
            <span class="text-[11px] font-bold text-[#1D4ED8]">코치 핵심 큐잉</span>
            <p class="text-[13px] font-bold text-[#111827] mt-0.5" style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(note || '호흡을 일정하게 유지하고 반동 없이 천천히 수행해 보세요.')}</p>
          </div>

          ${profile?.cue ? `<div class="p-3 rounded-xl bg-[#F4F6F9] text-[13px] text-[#374151]">${profile.cue}</div>` : ''}

          <button type="button" id="btn-close-guide" class="tap-scale w-full py-3.5 rounded-2xl hero-navy text-white text-[14px] font-bold">확인했어요</button>
        </div>
      `);
      document.getElementById('btn-close-guide').addEventListener('click', closeModal);
      document.getElementById('fg-pt-guide')?.addEventListener('change', e => {
        const index = Number(e.target.value), guide = ptGuides[index];
        if (guide) void openFormGuideModal(title, homeworkNote || guide.note || '', guide.videoUrl, guide.videoId, exerciseName, ptGuides, index, homeworkNote);
      });
      const slot = document.getElementById('fg-video-slot');
      if (slot && (resolvedUrl || (videoId && state.isLive))) {
        const member = state.memberName, date = state.selectedDate;
        const auth = state.appMode === 'coach' ? { password: state.trainerPassword } :
          state.session ? { session: state.session } : { token: state.token };
        await mountReliableVideo(slot, resolvedUrl, videoId, member, date, auth);
      }
    }

    async function mountReliableVideo(slot, resolvedUrl, videoId, member, date, auth) {
      let generation = 0, automaticRetry = false, timer;
      const active = () => slot.isConnected && document.getElementById('modal-backdrop')?.classList.contains('flex');
      const clear = () => clearTimeout(timer);
      const failure = async (allowAutomaticRetry = true) => {
        clear();
        if (!active()) return;
        if (allowAutomaticRetry && !automaticRetry && videoId) {
          automaticRetry = true;
          await load(true);
          return;
        }
        slot.innerHTML = '<div role="alert" class="p-4 rounded-2xl bg-[#F4F6F9] text-center space-y-2"><p class="text-[13px] font-bold">영상을 재생하지 못했어요.</p><p class="text-[12px] text-[#475569]">연결 상태를 확인하고 다시 시도해 주세요. 원래 운동 기록은 유지됩니다.</p><button type="button" data-video-retry class="hero-navy text-white rounded-xl px-4 py-3 text-[13px] font-bold">다시 재생하기</button></div>';
        slot.querySelector('[data-video-retry]')?.addEventListener('click', () => { automaticRetry = false; void load(true); });
      };
      async function load(refresh = false) {
        clear();
        const attempt = ++generation;
        if (!active()) return;
        slot.innerHTML = '<div role="status" class="p-4 rounded-2xl bg-[#F4F6F9] text-center text-[12px] font-bold text-[#1D4ED8]">영상을 불러오는 중...</div>';
        try {
          const url = videoId && (refresh || !resolvedUrl) ?
            await resolvePlayableVideoUrl(videoId, auth, member, date, refresh,
              () => active() && generation === attempt) : resolvedUrl;
          if (!active() || generation !== attempt) return;
          slot.innerHTML = buildVideoPlayerHtml(url);
          const video = slot.querySelector('video');
          if (!video) return;
          const current = () => active() && generation === attempt && video.isConnected;
          const retry = () => { if (current()) void failure(); };
          // A slow but progressing initial download should not be discarded
          // at eight seconds. Recover after eight seconds of inactivity, with
          // a hard limit per attempt so a trickling response cannot hang.
          let starting = video.readyState < 2;
          const startupDeadline = Date.now() + 30000;
          const watchStartup = () => {
            if (!current() || !starting) return;
            clear();
            timer = setTimeout(retry, Math.max(0, Math.min(8000, startupDeadline - Date.now())));
          };
          const clearCurrent = () => { if (current()) { starting = false; clear(); } };
          video.addEventListener('error', retry, { once: true });
          video.addEventListener('loadedmetadata', () => { if (starting) watchStartup(); }, { once: true });
          video.addEventListener('progress', () => { if (starting) watchStartup(); });
          video.addEventListener('loadeddata', clearCurrent, { once: true });
          video.addEventListener('playing', clearCurrent);
          video.addEventListener('waiting', () => {
            if (!current()) return;
            if (starting) return; // only real download progress renews the startup timeout
            clear(); if (!video.paused) timer = setTimeout(retry, 8000);
          });
          video.addEventListener('pause', () => { if (video.readyState >= 2) clearCurrent(); });
          video.addEventListener('ended', clearCurrent);
          if (video.error) retry();
          else if (starting) watchStartup();
        } catch {
          // Direct grant reads already get one bounded foreground retry.
          // A failing grant must not cascade into another automatic attempt.
          if (active() && generation === attempt) await failure(!String(videoId || '').startsWith('direct:'));
        }
      }
      await load();
    }

    function openAddRoutineModal() {
      if (state.isLive && !state.workoutReadVerified) {
        showToast('운동을 추가하려면 최신 기록을 먼저 불러와 주세요.');
        return;
      }
      openModal('개인운동 직접 추가', `
        <form id="add-routine-form" class="space-y-3">
          <input id="ar-name" required placeholder="운동 이름 (예: 힙 쓰러스트)" class="w-full text-sm px-4 py-3 rounded-2xl bg-[#F4F6F9]" />
          <div class="grid grid-cols-3 gap-2">
            <input id="ar-weight" placeholder="무게(kg)" class="w-full text-sm px-3 py-2.5 rounded-2xl bg-[#F4F6F9]" />
            <input id="ar-sets" type="number" min="1" value="3" placeholder="세트" class="w-full text-sm px-3 py-2.5 rounded-2xl bg-[#F4F6F9]" />
            <input id="ar-reps" type="number" min="1" value="12" placeholder="횟수" class="w-full text-sm px-3 py-2.5 rounded-2xl bg-[#F4F6F9]" />
          </div>
          <input id="ar-note" placeholder="메모 (선택)" class="w-full text-sm px-4 py-3 rounded-2xl bg-[#F4F6F9]" />
          <button type="submit" class="w-full py-3.5 rounded-2xl hero-navy text-white text-sm font-bold">개인운동에 추가</button>
        </form>
      `);
      document.getElementById('add-routine-form').addEventListener('submit', e => {
        e.preventDefault();
        const name = document.getElementById('ar-name').value.trim();
        if (!name) return;
        const sets = Math.max(1, Number(document.getElementById('ar-sets').value) || 3);
        state.record.routines.push({
          id: Date.now(),
          routineType: 'homework',
          name,
          weight: document.getElementById('ar-weight').value.trim(),
          sets: String(sets),
          reps: document.getElementById('ar-reps').value.trim() || '12',
          note: document.getElementById('ar-note').value.trim(),
          completedSets: Array(sets).fill(true)
        });
        closeModal();
        state.lessonView='personal';
        triggerConfetti();
        enqueueWorkoutSave();
        renderAll();
      });
    }

    function openPRShareModal(pr) {
      const shareText = `[FIT-CONNECT 신기록 달성!] ${state.memberName} 회원님 · ${pr.name} ${pr.previous}kg → ${pr.current}kg (+${pr.current - pr.previous}kg 증량 성공!)`;
      openModal('최고 기록(PR) 달성 카드', `
        <div class="space-y-4">
          <div class="p-6 rounded-[24px] hero-navy text-white text-center space-y-2 shadow-lg">
            <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-white/15 text-[#5EEAD4]">NEW PERSONAL RECORD</span>
            <h4 class="text-[22px] font-extrabold mt-2">${escapeHtml(pr.name)}</h4>
            <p class="text-[32px] font-extrabold tabular-nums text-[#60A5FA]">${pr.current}kg</p>
            <p class="text-[13px] text-white/85">지난주 ${pr.previous}kg 대비 <strong>+${pr.current - pr.previous}kg</strong> 성장!</p>
            <p class="text-[11px] text-white/60 pt-2">FIT-CONNECT · ${escapeHtml(state.memberName)} · ${state.selectedDate}</p>
          </div>
          <button type="button" id="btn-copy-pr" class="tap-scale w-full py-3.5 rounded-2xl card-teal text-white text-[14px] font-bold">
            기록 텍스트 복사해서 공유하기
          </button>
        </div>
      `);
      document.getElementById('btn-copy-pr').addEventListener('click', () => {
        copyTextSafe(shareText);
        showToast('신기록 문구가 복사되었어요! 카톡에 붙여넣어 보세요');
      });
    }

    // Date-specific magazine selection: a different lead article each day.
    // Use canonical array indexes so list buttons always open the correct text.
    function getDailyMagazinePicks(dateStr) {
      const items = Array.isArray(state.columns) ? state.columns : [];
      if (!items.length) return [];
      const day = Math.floor(Date.parse(dateStr + 'T00:00:00Z') / 86400000);
      // Exactly one article per category each day. Rotate independently within
      // each category; use the original indexes for opening the right article.
      return ['회복/습관', '영양/식단', '트레이닝'].map(category => {
        const options = items.map((col, index) => ({ col, index }))
          .filter(item => item.col?.category === category);
        if (!options.length) return null;
        // Daily auto-published articles take priority on their own date.
        // If publishing fails, retain the existing date-based rotation.
        const todaysArticle = options.find(item => String(item.col.published_at || '').slice(0,10) === dateStr);
        return todaysArticle || options[((day % options.length) + options.length) % options.length];
      }).filter(Boolean);
    }

    function renderHomeMagazine() {
      return `
        ${!state.columns.length ? '<p class="text-[13px] leading-[1.7] text-[#64748B] py-2">발행된 매거진을 불러오는 중이거나 아직 표시할 글이 없어요.</p>' : ''}
        ${getDailyMagazinePicks(state.selectedDate).map(({ col, index }, idx) => `
          <button type="button" data-colidx="${index}" class="mag-item-btn tap-scale w-full p-3.5 rounded-2xl ${idx === 0 ? 'bg-[#EFF6FF]' : 'bg-[#F4F6F9]'} text-left flex items-center justify-between gap-3">
            <div class="min-w-0">
              <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full ${idx === 0 ? 'bg-[#1D4ED8] text-white' : 'bg-[#0F766E] text-white'}">${escapeHtml(col.category || '인사이트')}</span>
              <p class="text-[15px] font-extrabold text-[#0F172A] mt-2 leading-[1.55] line-clamp-2 break-keep">${escapeHtml(col.title)}</p>
              <p class="text-[13px] text-[#475569] mt-1 leading-[1.6] line-clamp-2 break-keep">${escapeHtml(col.summary || '')}</p>
            </div>
            <span class="w-8 h-8 rounded-full bg-white text-[#1D4ED8] flex items-center justify-center shrink-0 font-bold text-sm shadow-sm">›</span>
          </button>
        `).join('')}
      `;
    }

    function bindMagazineButtons(root = document) {
      root.querySelectorAll('.mag-item-btn').forEach(button => {
        button.addEventListener('click', () => openMagazineModal(Number(button.dataset.colidx)));
      });
    }

    function openMagazineModal(idx) {
      // Members can choose only today's three featured articles (one per
      // category). Coaches can browse the entire archive.
      if (state.appMode === 'member') {
        const todayIndexes = getDailyMagazinePicks(state.selectedDate).map(item => item.index);
        state.activeColumnIdx = todayIndexes.includes(idx) ? idx : (todayIndexes[0] ?? 0);
      } else if (typeof idx === 'number') {
        state.activeColumnIdx = idx;
      }
      const item = state.columns[state.activeColumnIdx] || state.columns[0];
      if (!item) return;
      const rawLines = (Array.isArray(item.content) ? item.content : [String(item.content || '')])
        .map(line => String(line || '').trim()).filter(Boolean);
      const sourceLines = rawLines.filter(line => line.startsWith('[[source]]'));
      const lines = rawLines.filter(line => !line.startsWith('[[source]]'));
      const references = sourceLines.map(line => {
        const [label, link] = line.slice(10).split('|');
        try {
          const u = new URL(String(link || '').trim());
          if (u.protocol !== 'https:') return null;
          return { title: String(label || '').trim() || u.hostname, url: u.href };
        } catch { return null; }
      }).filter(Boolean);
      const currentCategory = item.category || '인사이트';
      const choices = state.appMode === 'member'
        ? getDailyMagazinePicks(state.selectedDate)
        : state.columns.map((col, index) => ({ col, index }));
      // Build navigation before rendering; avoid deeply nested HTML templates.
      const uniqueCategories = [...new Set(choices.map(x => x.col.category || '인사이트'))];
      const magazineTabs = uniqueCategories.map(category => {
        const candidate = choices.find(x => (x.col.category || '인사이트') === category);
        const selected = currentCategory === category;
        return '<button type="button" data-cidx="' + candidate.index +
          '" class="col-tab-btn shrink-0 px-3.5 py-2.5 rounded-full text-[13px] font-semibold ' +
          (selected ? 'bg-[#1E3A8A] text-white' : 'bg-[#EFF3F9] text-[#334155]') + '">' +
          escapeHtml(category) + '</button>';
      }).join('');
      const magazineTabsHtml = '<nav aria-label="매거진 카테고리" class="flex gap-2 overflow-x-auto pb-1">' +
        magazineTabs + '</nav>';
      const categoryArticles = state.appMode === 'coach'
        ? state.columns.map((col,index)=>({col,index})).filter(x=>(x.col.category||'인사이트') === currentCategory)
        : [];
      const magazineArticlePicker = categoryArticles.length > 1
        ? '<div class="space-y-1.5"><label for="mag-article-select" class="text-[12px] font-semibold text-[#475569]">이 카테고리의 다른 글</label>' +
          '<select id="mag-article-select" class="w-full rounded-xl border border-[#D8E2EE] bg-white px-3 py-3 text-[14px] font-medium text-[#0F172A]">' +
          categoryArticles.map(({col,index})=>'<option value="'+index+'" '+(index===state.activeColumnIdx?'selected':'')+'>'+escapeHtml(col.title)+'</option>').join('') +
          '</select></div>' : '';
      openModal('FIT-CONNECT MAGAZINE', `
        <article class="space-y-5 pb-2" aria-label="${escapeHtml(item.title || '매거진')}">
          ${magazineTabsHtml}
          ${magazineArticlePicker}
          <header class="rounded-[22px] border border-[#D9E5F5] bg-[#F4F8FE] px-5 py-5 space-y-3">
            <span class="inline-block text-[12px] font-bold text-[#1D4ED8]">${escapeHtml(item.category || '코치 칼럼')}</span>
            <h4 class="text-[22px] font-extrabold leading-[1.4] tracking-tight text-[#0F172A] break-keep">${escapeHtml(item.title)}</h4>
            ${item.summary ? `<p class="text-[15px] font-medium text-[#334155] leading-[1.75] break-keep">${escapeHtml(item.summary)}</p>` : ''}
          </header>
          <div class="px-1 space-y-5">
            ${lines.map(line => `<p class="text-[16px] leading-[1.95] text-[#1E293B] break-keep whitespace-pre-line">${escapeHtml(line)}</p>`).join('')}
          </div>
          ${references.length ? `
          <aside class="mx-1 border-t border-[#CBD5E1] pt-4 space-y-2.5" aria-label="참고 자료">
            <h5 class="text-[13px] font-extrabold text-[#334155]">참고 자료 · 근거</h5>
            <ol class="space-y-2">
              ${references.map((ref, i) => `<li class="text-[12px] leading-[1.7] text-[#475569]">
                <a href="${escapeHtml(ref.url)}" target="_blank" rel="noopener noreferrer" class="underline underline-offset-2 decoration-[#94A3B8] text-[#1D4ED8] break-words">[${i+1}] ${escapeHtml(ref.title)} ↗</a>
              </li>`).join('')}
            </ol>
          </aside>` : ''}
          <footer class="border-t border-[#E2E8F0] pt-4">
            <div class="flex items-center gap-3 rounded-2xl bg-[#EFF6FF] border border-[#DBEAFE] px-4 py-3.5">
              <div class="w-10 h-10 shrink-0 rounded-full bg-[#1E3A8A] text-white flex items-center justify-center text-[15px] font-extrabold" aria-hidden="true">코치</div>
              <div class="min-w-0 flex-1">
                <p class="text-[11px] font-bold tracking-wide text-[#1D4ED8]">FIT-CONNECT 전문 코치 칼럼</p>
                <p class="text-[16px] font-extrabold text-[#0F172A] mt-0.5">작성 · ${escapeHtml(item.author || '신명진 코치')}</p>
              </div>
              ${item.published_at ? `<time class="text-[11px] text-[#64748B] shrink-0" datetime="${escapeHtml(item.published_at)}">${escapeHtml(item.published_at)}</time>` : ''}
            </div>
          </footer>
        </article>
      `);
      document.querySelectorAll('.col-tab-btn').forEach(b => {
        b.addEventListener('click', () => openMagazineModal(Number(b.dataset.cidx)));
      });
      document.getElementById('mag-article-select')?.addEventListener('change', e => {
        openMagazineModal(Number(e.target.value));
      });
    }

    // --- Coach Modals (Unified One-Stop Detail & Immediate Reply Sheet) ---
    let coachLoginVersion = 0;
    let coachQuickSession = {};
    async function enterCoachWithPassword(pw, isAuto) {
      const version = ++coachLoginVersion;
      coachQuickSession = {};
      const date = state.selectedDate;
      const isCurrentLogin = () => version === coachLoginVersion;
      if (isLiveOrigin) {
        try {
          const v = await postRecords({ action: 'verify', password: pw, date });
          if (!isCurrentLogin()) return false;
          if (v?.status !== 'success') {
            if (isAuto) {
              try {
                localStorage.removeItem('fit_coach_pw_v2');
                localStorage.removeItem('fit_coach_auto_v1');
              } catch {}
              return false;
            }
            showToast('비밀번호가 일치하지 않아요');
            return false;
          }
          state.trainerPassword = 'coach-cookie';
          try {
            localStorage.removeItem('fit_coach_pw_v2');
            localStorage.setItem('fit_coach_auto_v1', '1');
          } catch {}
          const legacyMembers = postAppsScript({ action: 'listMembers', password: pw }).catch(() => null);
          const [ovRes, fastRes] = await Promise.allSettled([
            postRecords({ action: 'trainerOverview', password: pw, date }),
            postRecords({ action: 'listMembersFast', password: pw, date })
          ]);
          if (!isCurrentLogin()) return false;
          const ov = ovRes.status === 'fulfilled' ? ovRes.value : null;
          const fast = fastRes.status === 'fulfilled' ? fastRes.value : null;
          const tokenMap = Object.create(null);
          let localAdded = [];
          try {
            Object.assign(tokenMap, JSON.parse(localStorage.getItem('fit_member_tokens_v2') || '{}'));
            localAdded = JSON.parse(localStorage.getItem('fit_added_members_v2') || '[]');
          } catch {}
          const membersFrom = source => Array.isArray(source) ? source
            : Array.isArray(source?.members) ? source.members : Array.isArray(source?.data) ? source.data : [];
          const attachMembers = (target, entries, archived) => {
            let added = false;
            for (const entry of entries) {
              const name = String(typeof entry === 'string' ? entry : entry?.name || entry?.member || '').trim();
              if (!name || archived.has(name)) continue;
              const token = entry?.token || entry?.memberToken || extractTokenValue(entry?.url || entry?.link || '');
              const previousToken = tokenMap[name];
              if (token) tokenMap[name] = token;
              const existing = target.find(member => member.name === name);
              if (existing) {
                if ((!existing.token || existing.token === previousToken) && tokenMap[name]) existing.token = tokenMap[name];
              } else {
                target.push({ name, lastDate: '', activeToday: false, pendingWorkout: false, pendingDiet: false,
                  weeklyWorkoutDays: 0, token: tokenMap[name] || '' });
                added = true;
              }
            }
            return added;
          };
          const archivedMembers = new Set(Array.isArray(fast?.archivedMembers) ? fast.archivedMembers : []);
          const hasOverview = ov?.status === 'success' && Array.isArray(ov.members);
          const hasFastList = fast?.status === 'success' && Array.isArray(fast.members);
          const merged = hasOverview ? ov.members.filter(m => !archivedMembers.has(m.name))
            .map(m => ({ ...m, token: m.token || tokenMap[m.name] || '' })) : [];
          attachMembers(merged, membersFrom(fast), archivedMembers);
          if (!hasOverview && !hasFastList) {
            attachMembers(merged, membersFrom(await legacyMembers), archivedMembers);
            if (!isCurrentLogin()) return false;
          }
          localAdded.forEach(lm => {
            if (lm?.name && !archivedMembers.has(lm.name) && !merged.some(sm => sm.name === lm.name)) {
              merged.unshift(lm);
            }
          });
          state.archivedMemberNames = [...archivedMembers];
          state.trainerOverview = merged;
          state.isLive = true;
          const nativeMembers = new Set(fast?.nativeMembers || []);
          const refreshLegacyOverview = () => postAppsScript({ action: 'trainerOverview', password: pw, date }).then(asOv => {
            if (!isCurrentLogin() || state.appMode !== 'coach' || state.selectedDate !== date) return;
            const archived = new Set(state.archivedMemberNames || []);
            if (asOv?.status === 'success' && Array.isArray(asOv.members)) {
              const byName = new Map(asOv.members.map(m => [m.name, m]));
              let changed = false;
              state.trainerOverview = (state.trainerOverview || []).map(m => {
                const am = byName.get(m.name);
                if (!am || nativeMembers.has(m.name)) return m;
                changed = true;
                return {
                  ...m,
                  lastDate: (am.lastDate || '') > (m.lastDate || '') ? am.lastDate : m.lastDate,
                  activeToday: Boolean(m.activeToday || am.activeToday),
                  workoutToday: Boolean(m.workoutToday || am.workoutToday),
                  dietToday: Boolean(m.dietToday || am.dietToday),
                  pendingWorkout: Boolean(m.pendingWorkout || am.pendingWorkout),
                  pendingDiet: Boolean(m.dietToday ? m.pendingDiet : (m.pendingDiet || am.pendingDiet)),
                  feedbackDone: Boolean(m.feedbackDone || am.feedbackDone),
                  weeklyWorkoutDays: Math.max(Number(m.weeklyWorkoutDays) || 0, Number(am.weeklyWorkoutDays) || 0)
                };
              });
              asOv.members.forEach(am => {
                if (am?.name && !nativeMembers.has(am.name) && !archived.has(am.name) && !state.trainerOverview.some(x => x.name === am.name)) {
                  state.trainerOverview.push({ ...am, token: tokenMap[am.name] || '' });
                  changed = true;
                }
              });
              if (changed && state.appMode === 'coach') renderAll();
            }
          }).catch(() => {});
          const needLegacyOverview = members => members.some(m => !nativeMembers.has(m.name)) || !fast;
          const requestedOverview = needLegacyOverview(merged);
          state.coachNativeOverview = hasFastList && hasOverview && !requestedOverview;
          if (requestedOverview) refreshLegacyOverview();
          if (hasOverview || hasFastList) legacyMembers.then(source => {
            if (!isCurrentLogin() || state.appMode !== 'coach') return;
            const added = attachMembers(state.trainerOverview, membersFrom(source), new Set(state.archivedMemberNames || []));
            if (added) {
              if (needLegacyOverview(state.trainerOverview)) {
                state.coachNativeOverview = false;
                if (!requestedOverview) {
                  if (state.selectedDate !== date) {
                    return enterCoachWithPassword(state.trainerPassword, true);
                  }
                  refreshLegacyOverview();
                }
              }
              if (!document.querySelector('input:focus, textarea:focus, select:focus')) renderAll();
            }
          }).catch(() => {});
        } catch {
          if (isCurrentLogin() && !isAuto) showToast('코치 인증 중 오류가 발생했어요');
          return false;
        }
      } else {
        state.trainerPassword = pw;
        try { localStorage.removeItem('fit_coach_pw_v2'); } catch {}
        const baseMock = [
          { name: '김윤지', lastDate: state.selectedDate, activeToday: true, pendingWorkout: true, pendingDiet: true, weeklyWorkoutDays: 2 },
          { name: '이서연', lastDate: state.selectedDate, activeToday: true, pendingWorkout: false, pendingDiet: true, weeklyWorkoutDays: 3 },
          { name: '최민수', lastDate: shiftDateStr(state.selectedDate, -5), activeToday: false, pendingWorkout: false, pendingDiet: false, weeklyWorkoutDays: 0 }
        ];
        let localAdded = [];
        try { localAdded = JSON.parse(localStorage.getItem('fit_added_members_v2') || '[]'); } catch {}
        localAdded.forEach(lm => {
          if (lm?.name && !baseMock.some(sm => sm.name === lm.name)) baseMock.unshift(lm);
        });
        state.trainerOverview = baseMock;
      }
      state.appMode = 'coach';
      if(state.isLive)void loadCoachPrefs().then(()=>{if(state.appMode==='coach')renderAll();}).catch(()=>showToast('회원 설정을 불러오지 못했어요'));
      state.coachOverviewDate = date;
      state.coachOverviewStatus = '';
      state.coachTab = 'coaching';
      const hasPending = state.trainerOverview.some(m => m.pendingWorkout || m.pendingDiet);
      state.coachFilter = hasPending ? 'pending' : 'all';
      state.fabOpen = false;
      closeModal();
      showToast(isAuto ? '저장된 코치 인증으로 바로 입장했어요' : '코치 모드로 전환되었어요');
      renderAll();
      return true;
    }

    async function openTrainerLoginModal() {
      let savedPw = state.trainerPassword || '';
      if (!savedPw) {
        try { if (localStorage.getItem('fit_coach_auto_v1')==='1') savedPw='coach-cookie'; } catch {}
      }
      if (savedPw) {
        showToast('코치 인증 확인 중...');
        const ok = await enterCoachWithPassword(savedPw, true);
        if (ok) return;
      }
      openModal('코치 전용 로그인', `
        <form id="coach-login-form" class="space-y-3">
          <p class="text-[12px] text-[#6B7280]">기존 FIT-CONNECT 트레이너 비밀번호를 입력하면 전체 회원 현황을 불러옵니다.</p>
          <input id="coach-pw" name="coach-pin-manual" type="password" autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" value="" required placeholder="트레이너 비밀번호 직접 입력" class="w-full text-sm px-4 py-3 rounded-2xl bg-[#F4F6F9]" />
          <button type="submit" class="w-full py-3.5 rounded-2xl hero-navy text-white text-sm font-bold">코치 모드로 전환</button>
        </form>
      `);
      const pwEl = document.getElementById('coach-pw');
      if (pwEl) pwEl.value = '';
      document.getElementById('coach-login-form').addEventListener('submit', async e => {
        e.preventDefault();
        const pw = document.getElementById('coach-pw').value;
        await enterCoachWithPassword(pw, false);
      });
    }

    async function fetchMemberForCoach(memberName, detailDate) {
      if (!state.isLive || !state.trainerPassword) {
        return { daily: state.record, history: { previous: {} } };
      }
      const weekDays = buildWeekDays(detailDate);
      const memberAuth = { member: memberName, password: state.trainerPassword };
      const readCoachRecords = date => postRecords({ ...memberAuth, action: 'read', date });
      const readCoachLegacy = async (records, date) => records?.nativeDaily
        ? unwrapDailyRecord(records)
        : readAppsDailyRecord({ ...memberAuth, date });
      async function loadSchedule(date) {
        const fromRecords = await readCoachRecords(date).catch(() => null);
        const preferred = await readCoachLegacy(fromRecords, date).catch(() => null);
        return getPtSchedule(preferred) ??
          (fromRecords ? getPtSchedule(unwrapDailyRecord(fromRecords)) || { ptScheduled: false, ptTime: '' } : null);
      }
      const exerciseSuggestionsRequest = postRecords({ ...memberAuth, action: 'memberInsights', date: detailDate }).catch(()=>null);
      const dailyRecords = readCoachRecords(detailDate);
      const dailyRequests = Promise.allSettled([
        dailyRecords,
        dailyRecords.catch(() => null).then(records => readCoachLegacy(records, detailDate)),
        postRecords({ ...memberAuth, action: 'workoutHistory', date: detailDate, month: detailDate.slice(0, 7) })
      ]);
      const otherDates = weekDays.map(({ fullDate }) => fullDate).filter(date => date !== detailDate);
      const weekPtRequest = postRecords({ ...memberAuth, action: 'coachPtWeek', date: detailDate })
        .catch(() => null).then(async result => {
          if (result?.status === 'success' && result.schedules &&
              otherDates.every(date => typeof result.schedules[date]?.ptScheduled === 'boolean')) {
            return Object.fromEntries(otherDates.map(date => [date, result.schedules[date]]));
          }
          const entries = await Promise.all(otherDates.map(async date => [date, await loadSchedule(date)]));
          return Object.fromEntries(entries);
        });
      const [dRecRes, dAsRes, hRes] = await dailyRequests;
      const recObj = dRecRes.status === 'fulfilled' ? unwrapDailyRecord(dRecRes.value) : null;
      const asObj = dAsRes.status === 'fulfilled' ? dAsRes.value : null;
      const hasDietData = obj => obj?.diet && ['breakfast', 'lunch', 'dinner', 'snack'].some(k => {
        const ml = obj.diet[k];
        return ml && (String(ml.desc || '').trim() || (Array.isArray(ml.photos) && ml.photos.length > 0) || Number(ml.cal) > 0);
      });
      const asHasRoutines = Array.isArray(asObj?.routines) && asObj.routines.length > 0;
      const recHasRoutines = Array.isArray(recObj?.routines) && recObj.routines.length > 0;
      const baseChosen = asHasRoutines ? asObj : (recHasRoutines ? recObj : ((asObj && (asObj.headerMessage || asObj.diet || asObj.memos)) ? asObj : (recObj || asObj || {})));
      const mergedCoachDiet = mergeDietRecords(asObj?.diet, recObj?.diet, recObj?.deletedPhotoMeals || []);
      const chosen = {
        ...(baseChosen || {}),
        ...(getPtSchedule(asObj) ?? getPtSchedule(recObj)),
        diet: mergedCoachDiet,
        ...(asObj && hasDietData(asObj) ? { feedback: asObj.feedback || baseChosen?.feedback, memos: (Array.isArray(asObj.memos) && asObj.memos.length) ? asObj.memos : baseChosen?.memos } : {}),
        mealFeedback: recObj?.mealFeedback || {},
        mealReview: recObj?.mealReview || {},
        ...(recObj?.coachFeedbackStored
          ? { headerMessage: recObj.headerMessage, feedback: recObj.feedback }
          : {})
      };
      const weekPtMap = Object.fromEntries(weekDays.map(({ fullDate }) => [fullDate, null]));
      if (recObj || asObj) {
        weekPtMap[detailDate] = getPtSchedule(chosen) || { ptScheduled: false, ptTime: '' };
      }
      return {
        daily: chosen,
        history: (hRes.status === 'fulfilled' && hRes.value?.status === 'success') ? hRes.value : { previous: {} },
        weekPtMap,
        weekPtRequest,
        exerciseSuggestionsRequest
      };
    }

    function memberLinkUrl(base, member, token, date) {
      const url = new URL(base);
      if (date) url.searchParams.set('date', date);
      url.hash = new URLSearchParams({ name: member, token }).toString();
      return url.toString();
    }

    function extractTokenValue(raw) {
      const value = String(raw || '').trim();
      if (!value.includes('token=')) return value;
      try {
        const url = new URL(/^(https?:|[/?#])/i.test(value) ? value : '?' + value, window.location.origin);
        return (new URLSearchParams(url.hash.slice(1)).get('token') || url.searchParams.get('token') || '').trim();
      } catch { return ''; }
    }

    function saveMemberTokenLocal(memberName, tokenVal) {
      const mObj = (state.trainerOverview || []).find(x => x.name === memberName);
      if (mObj) mObj.token = tokenVal;
      try {
        const map = JSON.parse(localStorage.getItem('fit_member_tokens_v2') || '{}');
        map[memberName] = tokenVal;
        localStorage.setItem('fit_member_tokens_v2', JSON.stringify(map));
        const prevAdded = JSON.parse(localStorage.getItem('fit_added_members_v2') || '[]');
        const idx = prevAdded.findIndex(x => x.name === memberName);
        if (idx >= 0) prevAdded[idx].token = tokenVal;
        else prevAdded.unshift({ name: memberName, lastDate: state.selectedDate, activeToday: false, pendingWorkout: false, pendingDiet: false, weeklyWorkoutDays: 0, token: tokenVal });
        localStorage.setItem('fit_added_members_v2', JSON.stringify(prevAdded));
      } catch {}
    }

    async function verifyMemberLink(memberName, token) {
      try {
        const access = await requestRecords({
          action: 'memberSession', member: memberName, date: state.selectedDate, token
        });
        return access?.status === 'success' && Boolean(access.session);
      } catch (error) {
        if (error?.status === 403) return false;
        throw error;
      }
    }

    async function resolveMemberToken(memberName) {
      const mObj = (state.trainerOverview || []).find(x => x.name === memberName);
      const cached = extractTokenValue(mObj?.token || (memberName === state.memberName ? state.token : ''));
      if (!state.isLive) return cached;
      if (!state.trainerPassword) return '';
      if (cached && await verifyMemberLink(memberName, cached)) return cached;
      const response = await postAppsScript({
        action: 'getMemberLink', name: memberName, password: state.trainerPassword
      });
      if (response?.code === 'link_expired') {
        const error = new Error('회원 링크가 만료됐어요. 회원 상세에서 링크를 재발급해 주세요.');
        error.code = 'link_expired';
        throw error;
      }
      const token = extractTokenValue(response?.token || response?.url || response?.link || '');
      if (response?.status !== 'success' || !token || token === cached ||
          !await verifyMemberLink(memberName, token)) return '';
      saveMemberTokenLocal(memberName, token);
      return token;
    }

    function startMemberLinkCopy(linkPromise) {
      if (!navigator.clipboard?.write || typeof ClipboardItem !== 'function') return null;
      // Start the write during the tap so Safari can accept the link after verification.
      const text = linkPromise.then(link => {
        if (!link) throw new Error('Member link unavailable');
        return new Blob([link], { type: 'text/plain' });
      });
      text.catch(() => {});
      try {
        return navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]).then(() => true, () => false);
      } catch {
        return null;
      }
    }

    function showMemberLinkForCopy(link) {
      openModal('회원 전용 링크', `
        <div class="space-y-3">
          <label for="member-link-copy-value" class="block text-[13px] text-[#4B5563]">복사 버튼을 눌러 주세요. 복사가 막히면 링크를 길게 눌러 직접 복사할 수 있어요.</label>
          <input id="member-link-copy-value" type="text" readonly autocomplete="off" spellcheck="false" class="w-full text-base px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9]" />
          <button type="button" id="member-link-copy-retry" class="tap-scale w-full py-3.5 rounded-2xl hero-navy text-white text-[13px] font-extrabold">링크 복사</button>
        </div>
      `);
      const input = document.getElementById('member-link-copy-value');
      input.value = link;
      document.getElementById('member-link-copy-retry').addEventListener('click', async () => {
        if (await copyTextSafe(input.value)) {
          closeModal();
          showToast('회원 전용 링크를 복사했어요.');
        } else {
          input.focus();
          input.select();
          showToast('선택된 링크를 길게 눌러 복사해 주세요.');
        }
      });
    }

    async function copyOrShowMemberLink(link, clipboardWrite = null) {
      const copied = clipboardWrite ? await clipboardWrite : await copyTextSafe(link);
      if (!copied && (!state.isLive || (state.appMode === 'coach' && state.trainerPassword))) {
        showMemberLinkForCopy(link);
      }
      return copied;
    }

    // Device-local reminder queue. Sharing is initiated by the coach, never an automatic message.
    const coachJournalNoticeKey = 'fit_coach_journal_notices_v1';
    const coachNoticeKinds = { pt: 'PT 수업일지', homework: '개인운동 숙제' };
    function journalNoticeId(member, date, kind) { return JSON.stringify([member,date,kind]); }
    function normalizeJournalNotices(rows, now = Date.now()) {
      if (!Array.isArray(rows)) return [];
      const seen = new Set();
      return rows.filter(row => {
        if (!row || typeof row.member !== 'string' || !row.member.trim() || row.member.length > 100 ||
            !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Object.hasOwn(coachNoticeKinds,row.kind) ||
            !Number.isFinite(row.created) || row.created > now || now-row.created > 14*86400000 ||
            !['pending','sent'].includes(row.status)) return false;
        const id=journalNoticeId(row.member,row.date,row.kind);
        if(seen.has(id))return false;seen.add(id);return true;
      }).map(({member,date,kind,created,status})=>({member,date,kind,created,status})).slice(0,100);
    }
    function addJournalNotices(rows, member, date, kinds, now = Date.now()) {
      const next=normalizeJournalNotices(rows,now);
      for(const kind of new Set(kinds)){
        if(!next.some(row=>journalNoticeId(row.member,row.date,row.kind)===journalNoticeId(member,date,kind)))
          next.unshift({member,date,kind,created:now,status:'pending'});
      }
      return normalizeJournalNotices(next,now);
    }
    function journalNoticeText(row, link) {
      return row.member+' 회원님, 안녕하세요! 명진 트레이너입니다.\n'+row.date+' '+coachNoticeKinds[row.kind]+'가 등록되었어요.\n운동 내용과 수치, 등록된 자세 영상을 FIT-CONNECT에서 확인해 주세요.\n'+link;
    }
    function readJournalNotices(){
      try{return normalizeJournalNotices(JSON.parse(localStorage.getItem(coachJournalNoticeKey)||'[]'));}catch{return [];}
    }
    function writeJournalNotices(rows){
      try{localStorage.setItem(coachJournalNoticeKey,JSON.stringify(normalizeJournalNotices(rows)));return true;}catch{return false;}
    }
    function coachCanShareNotice(login=coachLoginVersion){
      return state.appMode==='coach'&&state.isLive&&!!state.trainerPassword&&coachLoginVersion===login;
    }
    function queueCoachJournalNotices(member,date,kinds){
      if(!coachCanShareNotice()||!kinds.length)return;
      if(!writeJournalNotices(addJournalNotices(readJournalNotices(),member,date,kinds)))showToast('일지는 저장됐지만 카톡 안내 대기 목록은 이 기기에 저장하지 못했어요.');
      else {
        const badge=document.getElementById('coach-journal-notice-count');
        if(badge)badge.textContent=readJournalNotices().filter(row=>row.status==='pending').length+'건 대기';
      }
    }
    function openCoachJournalNoticeList(){
      if(!coachCanShareNotice())return;
      const rows=readJournalNotices();
      openModal('일지 카카오톡 안내', `<div class="space-y-3">
        <p class="text-[12px] text-[#475569]">저장 완료된 일지입니다. 카톡에서 회원님을 직접 선택해 보내고, 전송 후 ‘보냈어요’를 눌러 주세요. 전송 완료 여부는 이 기기에서만 관리합니다.</p>
        ${rows.length?rows.map((row,i)=>`<div class="rounded-2xl bg-[#F4F6F9] p-3 flex items-center gap-2">
          <div class="flex-1 min-w-0"><p class="font-bold text-[13px] text-[#172B46]">${escapeHtml(row.member)} 회원님</p><p class="text-[11px] text-[#475569]">${escapeHtml(row.date)} · ${coachNoticeKinds[row.kind]}</p></div>
          <button type="button" data-journal-notice-index="${i}" class="tap-scale shrink-0 rounded-xl px-3 py-2 bg-[#FEE500] text-[#191919] text-[12px] font-extrabold">${row.status==='sent'?'다시 안내':'카톡 안내'}</button></div>`).join(''):'<p class="text-sm text-[#475569]">안내할 일지가 아직 없어요.</p>'}
      </div>`);
      document.querySelectorAll('[data-journal-notice-index]').forEach(button=>button.onclick=()=>{
        const row=rows[Number(button.dataset.journalNoticeIndex)];
        if(row)void openCoachJournalNotice(row);
      });
    }
    async function openCoachJournalNotice(row){
      const login=coachLoginVersion;
      if(!coachCanShareNotice(login))return;
      if(row.status==='sent'&&!window.confirm('이미 보냈다고 표시한 일지예요. 다시 안내할까요?'))return;
      openModal('카카오톡 안내 · '+row.member,`<div id="journal-notice-preview" class="space-y-3">
        <p class="text-[13px] font-bold text-[#172B46]">${escapeHtml(row.member)} 회원님 · ${escapeHtml(row.date)} · ${coachNoticeKinds[row.kind]}</p>
        <p class="text-[12px] text-[#475569]">회원 전용 링크를 확인하는 중이에요.</p>
        <textarea id="journal-notice-message" readonly rows="6" autocomplete="off" spellcheck="false" class="w-full rounded-xl bg-[#F4F6F9] p-3 text-[13px]"></textarea>
        <button id="journal-notice-share" type="button" disabled class="w-full rounded-xl bg-[#FEE500] text-[#191919] py-3 text-sm font-extrabold">공유창 열기 · 카카오톡 선택</button>
        <button id="journal-notice-copy" type="button" disabled class="w-full rounded-xl bg-[#F4F6F9] py-3 text-sm font-bold">문구와 링크 복사</button>
        <button id="journal-notice-sent" type="button" disabled class="w-full rounded-xl hero-navy text-white py-3 text-sm font-bold">카톡으로 보냈어요</button>
        <p id="journal-notice-status" role="status" class="text-[12px] text-[#475569]">다른 회원이나 단체방에는 보내지 마세요. 발송은 자동으로 되지 않습니다.</p>
        <button id="journal-notice-back" type="button" class="w-full py-2 text-sm font-bold">대기 목록</button>
      </div>`);
      const root=document.getElementById('journal-notice-preview');
      const current=()=>coachCanShareNotice(login)&&root?.isConnected&&document.getElementById('modal-backdrop')?.classList.contains('flex');
      const by=id=>root.querySelector('#journal-notice-'+id);
      by('back').onclick=openCoachJournalNoticeList;
      const status=by('status');
      let token;
      try{token=await resolveMemberToken(row.member);}catch{}
      if(!current())return;
      if(!token){status.textContent='유효한 회원 링크를 확인하지 못했어요. 회원 상세에서 링크를 확인한 후 다시 시도해 주세요.';return;}
      const link=memberLinkUrl(window.location.origin+'/',row.member,token,row.date);
      const message=journalNoticeText(row,link);
      by('message').value=message;
      root.querySelector('p:nth-child(2)').textContent='받는 사람을 확인하고 카카오톡으로 공유하세요.';
      const share=by('share'), copy=by('copy'), sent=by('sent');
      const ready=()=>{if(current())sent.disabled=false;};
      copy.disabled=false;
      share.disabled=typeof navigator.share!=='function';
      if(share.disabled)status.textContent='이 브라우저는 공유창을 지원하지 않아요. 문구와 링크를 복사해 카카오톡에 붙여넣어 주세요.';
      share.onclick=async()=>{
        if(!current())return;
        share.disabled=true;copy.disabled=true;
        try{await navigator.share({text:message});if(current()){status.textContent='공유창에 전달했어요. 실제 카톡 발송을 확인한 뒤 보냈어요를 눌러 주세요.';ready();}}
        catch(error){if(current())status.textContent=error?.name==='AbortError'?'공유를 취소했어요. 아직 발송 완료로 표시하지 않았어요.':'공유창을 열지 못했어요. 복사 버튼을 이용해 주세요.';}
        finally{if(current()){share.disabled=false;copy.disabled=false;}}
      };
      copy.onclick=async()=>{
        if(!current())return;
        copy.disabled=true;
        try{if(await copyTextSafe(message)){if(current()){status.textContent='복사했어요. 회원님 카카오톡에 붙여넣어 보내주세요.';ready();}}
        else if(current()){by('message').focus();by('message').select();status.textContent='문구를 직접 복사해 보내 주세요.';ready();}}
        finally{if(current())copy.disabled=false;}
      };
      sent.onclick=()=>{
        if(!current())return;
        const id=journalNoticeId(row.member,row.date,row.kind);
        if(!writeJournalNotices(readJournalNotices().map(item=>journalNoticeId(item.member,item.date,item.kind)===id?{...item,status:'sent'}:item))){
          status.textContent='발송 표시를 저장하지 못했어요. 중복 발송하지 않도록 확인해 주세요.';return;
        }
        closeModal();renderAll();showToast('카톡 안내 완료로 표시했어요.');
      };
    }

    async function copyMemberLink(memberName) {
      const base = isLiveOrigin ? (window.location.origin + window.location.pathname) : 'https://fit-connect.sinm54388.workers.dev/';
      showToast(`${memberName}님 전용 링크 확인 중...`);
      const linkPromise = resolveMemberToken(memberName).then(token => {
        if (state.isLive && (state.appMode !== 'coach' || !state.trainerPassword)) return '';
        return token ? memberLinkUrl(base, memberName, token) : '';
      });
      const clipboardWrite = startMemberLinkCopy(linkPromise);
      let link;
      try {
        link = await linkPromise;
      } catch (error) {
        showToast(error?.code === 'link_expired' ? error.message : '회원 링크를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      if (state.isLive && (state.appMode !== 'coach' || !state.trainerPassword)) return;
      if (link) {
        if (await copyOrShowMemberLink(link, clipboardWrite)) showToast('회원 전용 링크를 복사했어요.');
        return;
      }
      openModal(`${memberName}님 전용 링크 연결`, `
        <div class="space-y-3">
          <p class="text-[12px] text-[#4B5563] leading-relaxed">
            서버에서 <strong>${escapeHtml(memberName)}</strong>님의 토큰을 찾지 못했습니다. Google 시트에 등록된 링크(또는 토큰)가 있다면 아래에 붙여넣어 주세요.
          </p>
          <input id="tk-paste-inp" placeholder="회원 링크(?name=...&token=...) 또는 token 붙여넣기" class="w-full text-[12px] px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9] focus:outline-none" />
          <button type="button" id="tk-save-copy-btn" class="tap-scale w-full py-3.5 rounded-2xl hero-navy text-white text-[13px] font-extrabold">저장 후 전용 링크 복사</button>
        </div>
      `);
      document.getElementById('tk-save-copy-btn').addEventListener('click', async event => {
        const parsedTok = extractTokenValue(document.getElementById('tk-paste-inp').value);
        if (!parsedTok) { showToast('링크 또는 토큰을 붙여넣어 주세요'); return; }
        const button = event.currentTarget;
        button.disabled = true;
        try {
          if (state.isLive && !await verifyMemberLink(memberName, parsedTok)) {
            showToast('이 회원에게 연결된 유효한 링크인지 확인해 주세요.');
            return;
          }
          if (state.isLive && (state.appMode !== 'coach' || !state.trainerPassword)) return;
        } catch {
          showToast('회원 링크를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
          return;
        } finally {
          button.disabled = false;
        }
        saveMemberTokenLocal(memberName, parsedTok);
        if (await copyOrShowMemberLink(memberLinkUrl(base, memberName, parsedTok))) {
          closeModal();
          showToast('회원 전용 링크를 저장하고 복사했어요.');
        }
      });
    }

    async function reissueMemberLink(memberName, button) {
      if (state.appMode !== 'coach' || !state.isLive || !state.trainerPassword) return;
      if (!window.confirm(`${memberName} 회원님의 기존 링크를 만료시키고 새 링크를 발급할까요? 새 링크는 90일 동안 사용할 수 있어요.`)) return;
      button.disabled = true;
      try {
        const result = await postRecords({ action: 'memberLinkRotate', name: memberName,
          date: state.selectedDate, password: state.trainerPassword });
        if (!result.token) throw new Error('재발급 확인 실패');
        saveMemberTokenLocal(memberName, result.token);
        const copied = await copyOrShowMemberLink(memberLinkUrl(window.location.origin + '/', memberName, result.token));
        showToast(copied ? '새 링크를 복사했어요. 기존 링크는 만료됐어요.' : '새 링크를 발급했어요. 기존 링크는 만료됐어요.');
      } catch (error) {
        showToast(error?.code === 'legacy_member_link'
          ? '이 회원은 이전 기록 시스템에 연결돼 있어요. 기존 링크를 확인해 주세요.'
          : '재발급 결과를 확인할 수 없어요. 링크 버튼에서 현재 링크를 먼저 확인해 주세요.');
      } finally {
        button.disabled = false;
      }
    }

    let coachOverviewVersion = 0;
    async function refreshCoachOverview() {
      if (!state.isLive || state.appMode !== 'coach') return;
      if (!state.trainerPassword) {
        renderAll();
        await openTrainerLoginModal();
        return;
      }
      const version = ++coachOverviewVersion;
      const login = coachLoginVersion;
      const date = state.selectedDate;
      const password = state.trainerPassword;
      const stillCurrent = () => version === coachOverviewVersion && login === coachLoginVersion &&
        state.appMode === 'coach' && state.selectedDate === date && state.trainerPassword === password;
      const dateChanged = date !== state.coachOverviewDate;
      state.coachOverviewStatus = 'loading';
      if (dateChanged) renderAll();
      const btn = document.getElementById('coach-refresh-overview');
      if (btn) { btn.disabled = true; btn.textContent = '갱신 중…'; }
      try {
        const result = await postRecords({ action: 'trainerOverview', date, password });
        await loadCoachPrefs().catch(()=>showToast('회원 설정 갱신 실패'));
        if (!stillCurrent()) return;
        if (result?.status !== 'success' || !Array.isArray(result.members)) throw new Error(result?.code || '현황 조회 실패');
        const oldMembers = new Map((state.trainerOverview || []).map(m => [m.name, m]));
        state.trainerOverview = result.members.map(m => {
          const previous = oldMembers.get(m.name);
          return { ...previous, ...m, token: m.token || previous?.token || '' };
        });
        state.coachOverviewDate = date;
        state.coachOverviewStatus = '';
        state.coachFilter = state.coachFilter || 'pending';
        renderAll();
        if (!dateChanged) showToast('코치 현황을 최신 기록으로 갱신했어요 ✓');
      } catch (err) {
        if (!stillCurrent()) return;
        if ([401, 403].includes(err?.status)) {
          state.trainerPassword = '';
          state.trainerOverview = [];
          state.coachOverviewDate = '';
          state.coachOverviewStatus = 'login';
          try { localStorage.removeItem('fit_coach_auto_v1'); } catch {}
          renderAll();
          return;
        }
        state.coachOverviewStatus = 'error';
        if (dateChanged) renderAll();
        else if (btn) { btn.disabled = false; btn.textContent = '↻ 새로고침'; }
        showToast('현황 갱신 실패: ' + (err?.message || '네트워크 오류'));
      }
    }

    async function selectCoachDate(newDate) {
      if (!newDate || newDate === state.selectedDate) return;
      state.selectedDate = newDate;
      state.weekDays = buildWeekDays(newDate);
      if (!state.isLive) {
        renderAll();
      } else if (state.coachNativeOverview || !state.trainerPassword) {
        if (newDate === state.coachOverviewDate) renderAll();
        await refreshCoachOverview();
      } else {
        showToast(`${newDate} 현황 불러오는 중...`);
        await enterCoachWithPassword(state.trainerPassword, true);
      }
    }

    // One-Stop Member Detail & Immediate Reply Bottom Sheet
    let coachDetailModule;
    function loadCoachDetail() {
      if (!coachDetailModule) {
        coachDetailModule = import('/fit-coach-detail.mjs?v=20261221-kakao-share').catch(error => {
          coachDetailModule = null;
          throw error;
        });
      }
      return coachDetailModule;
    }

    async function openCoachDetailSheet(memberName, detailDate = state.selectedDate, queue = '') {
      const title = `${memberName} 회원님 · 상세 & 바로 답글`;
      const noticeLogin=coachLoginVersion;
      if(coachReturnScroll===null)coachReturnScroll=window.scrollY;
      openModal(title, '<div id="cd-loading" class="h-48 rounded-2xl skeleton"></div>', true);
      const loading = document.getElementById('cd-loading');
      const isCurrent = () => loading?.isConnected && document.getElementById('modal-backdrop').classList.contains('flex');
      try {
        const [{ renderCoachDetailSheet }, data] = await Promise.all([
          loadCoachDetail(), fetchMemberForCoach(memberName, detailDate), loadCoachPrefs().then(()=>saveCoachPref(memberName,{touch:true})).catch(()=>{showToast('회원 설정 동기화 실패 · 다시 열어 주세요');})
        ]);
        if (isCurrent()) renderCoachDetailSheet(memberName, detailDate, {...data, queue, onJournalSaved:kinds=>{if(coachCanShareNotice(noticeLogin))queueCoachJournalNotices(memberName,detailDate,kinds);}});
      } catch {
        if (isCurrent()) openModal(title, '<p class="text-sm text-[#475569]">회원 상세를 불러오지 못했어요. 닫은 뒤 다시 열어 주세요.</p>', true);
      }
    }

    function openAddMemberModal() {
      openModal('새 회원 등록', `
        <form id="add-member-form" class="space-y-3">
          <p class="text-[12px] text-[#6B7280]">새 회원님의 이름을 입력하면 서버에 정식 등록되고 전용 링크가 자동 발급됩니다.</p>
          <input id="am-name" required minlength="2" maxlength="30" placeholder="회원 이름 (예: 박지훈)" class="w-full text-sm px-4 py-3 rounded-2xl bg-[#F4F6F9] focus:outline-none" />
          <input id="am-msg" placeholder="첫 인사말 (비워두면 오늘의 코칭 팁 자동 적용)" class="w-full text-sm px-4 py-3 rounded-2xl bg-[#F4F6F9] focus:outline-none" />
          <button type="submit" id="am-submit-btn" class="tap-scale w-full py-3.5 rounded-2xl hero-navy text-white text-sm font-extrabold">회원 등록 및 링크 복사</button>
        </form>
      `);
      document.getElementById('add-member-form').addEventListener('submit', async e => {
        e.preventDefault();
        const mName = document.getElementById('am-name').value.trim();
        if (!mName) return;
        const btn = document.getElementById('am-submit-btn');
        if (btn) { btn.disabled = true; btn.textContent = '등록 중...'; }

        if (state.trainerOverview.some(x => x.name === mName)) {
          showToast('이미 등록된 회원입니다');
          if (btn) { btn.disabled = false; btn.textContent = '회원 등록 및 링크 복사'; }
          return;
        }
        let issuedTok = '';
        if (state.isLive && state.trainerPassword) {
          try {
            const addRes = await postAppsScript({ action: 'addMember', name: mName, password: state.trainerPassword });
            if (addRes?.status !== 'success' || !addRes?.token) {
              showToast('회원 등록 실패: ' + (addRes?.message || '서버 오류'));
              if (btn) { btn.disabled = false; btn.textContent = '회원 등록 및 링크 복사'; }
              return;
            }
            issuedTok = addRes.token;
            const dbRes = await postRecords({
              action: 'memberRegister', name: mName, linkToken: issuedTok, date: state.selectedDate, password: state.trainerPassword
            });
            if (dbRes?.status !== 'success') throw new Error(dbRes?.code || '회원 DB 등록 실패');
            issuedTok = dbRes.token || (dbRes.alreadyExists ? issuedTok : '');
            if (!issuedTok) throw new Error('새 링크 발급을 확인하지 못했어요. 회원 상세에서 링크를 확인해 주세요.');
          } catch (err) {
            showToast('회원 등록 오류: ' + (err?.message || '네트워크 확인'));
            if (btn) { btn.disabled = false; btn.textContent = '회원 등록 및 링크 복사'; }
            return;
          }
        }

        const firstMsg = document.getElementById('am-msg').value.trim();
        const newMemberObj = {
          name: mName,
          lastDate: state.selectedDate,
          activeToday: false,
          pendingWorkout: false,
          pendingDiet: false,
          weeklyWorkoutDays: 0,
          token: issuedTok
        };
        if (!state.trainerOverview.some(x => x.name === mName)) {
          state.trainerOverview.unshift(newMemberObj);
        }
        if (issuedTok) saveMemberTokenLocal(mName, issuedTok);

        if (firstMsg && state.isLive && state.trainerPassword) {
          await savePatchLive({ headerMessage: firstMsg }, mName);
        }

        closeModal();
        triggerConfetti();
        if (issuedTok) {
          const base = isLiveOrigin ? (window.location.origin + window.location.pathname) : 'https://fit-connect.sinm54388.workers.dev/';
          const copied = await copyOrShowMemberLink(memberLinkUrl(base, mName, issuedTok));
          showToast(copied ? `${mName} 회원 등록 완료! 전용 링크를 복사했어요.` : `${mName} 회원님이 등록되었어요.`);
        } else {
          showToast(`${mName} 회원님이 등록되었어요!`);
        }
        renderAll();
      });
    }

    async function archiveCoachMember(memberName, button) {
      if (!state.isLive || !state.trainerPassword) {
        showToast('실제 코치 모드에서만 회원을 보관할 수 있어요');
        return;
      }
      if (!window.confirm(`${memberName} 회원을 목록에서 제거할까요?\n\n운동·식단·영상 기록은 삭제하지 않고 보관합니다.`)) return;
      const typed = window.prompt('실수 방지를 위해 회원 이름을 그대로 입력해 주세요.', '');
      if (typed !== memberName) {
        if (typed !== null) showToast('회원 이름이 일치하지 않아 취소했어요');
        return;
      }
      button.disabled = true;
      button.textContent = '처리 중';
      try {
        const res = await postRecords({ action: 'memberArchive', name: memberName, date: state.selectedDate, password: state.trainerPassword });
        if (res?.status !== 'success') throw new Error(res?.code || '보관 실패');
        state.trainerOverview = state.trainerOverview.filter(x => x.name !== memberName);
        state.archivedMemberNames = [...new Set([...(state.archivedMemberNames || []), memberName])];
        try {
          const local = JSON.parse(localStorage.getItem('fit_added_members_v2') || '[]');
          localStorage.setItem('fit_added_members_v2', JSON.stringify(local.filter(x => x?.name !== memberName)));
        } catch {}
        renderAll();
        showToast(`${memberName} 회원을 목록에서 보관했어요. 기록은 유지됩니다.`);
      } catch (err) {
        button.disabled = false;
        button.textContent = '삭제';
        showToast('회원 보관 실패: ' + (err?.message || '네트워크 오류'));
      }
    }

    async function restoreCoachMember(memberName, button) {
      if (!state.isLive || !state.trainerPassword) return;
      button.disabled = true;
      button.textContent = '복원 중';
      try {
        const res = await postRecords({ action: 'memberRegister', name: memberName, date: state.selectedDate, password: state.trainerPassword });
        if (res?.status !== 'success') throw new Error(res?.code || '복원 실패');
        state.archivedMemberNames = (state.archivedMemberNames || []).filter(n => n !== memberName);
        await enterCoachWithPassword(state.trainerPassword, true);
        showToast(`${memberName} 회원을 복원했어요 ✓`);
      } catch (err) {
        button.disabled = false;
        button.textContent = '복원';
        showToast('회원 복원 실패: ' + (err?.message || '네트워크 오류'));
      }
    }

    function openColumnWriteModal() {
      openModal('새 코치 인사이트 칼럼 발행', `
        <form id="col-write-form" class="space-y-3">
          <select id="cw-cat" class="w-full text-sm px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9] font-bold">
            <option value="트레이닝">트레이닝</option>
            <option value="영양/식단">영양/식단</option>
            <option value="회복/습관">회복/습관</option>
          </select>
          <input id="cw-title" required minlength="3" maxlength="90" placeholder="제목 (예: 하체 운동 전 3분 스트레칭)" class="w-full text-sm px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9]" />
          <input id="cw-summary" required minlength="10" maxlength="280" placeholder="한 줄 요약 (10자 이상)" class="w-full text-sm px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9]" />
          <textarea id="cw-body" required rows="5" placeholder="본문 내용을 입력하세요 (줄바꿈으로 문단 구분)" class="w-full text-[15px] leading-[1.7] p-3.5 rounded-2xl bg-[#F4F6F9]"></textarea>
          <div class="border-t border-[#E2E8F0] pt-3 space-y-2">
            <p class="text-[13px] font-bold text-[#334155]">참고 자료 · 근거 <span class="font-normal text-[#64748B]">(선택)</span></p>
            <input id="cw-source-title" maxlength="180" placeholder="출처 이름 (예: ACSM 저항운동 권고문)" class="w-full text-[13px] px-3.5 py-3 rounded-xl bg-[#F4F6F9]" />
            <input id="cw-source-url" type="url" placeholder="원문 링크 (https://...)" class="w-full text-[13px] px-3.5 py-3 rounded-xl bg-[#F4F6F9]" />
            <p class="text-[11px] text-[#64748B] leading-relaxed">실제로 본문 내용과 관련된 출처만 입력해 주세요. 회원 화면에는 글 아래에 작게 표시됩니다.</p>
          </div>
          <button type="submit" class="w-full py-3.5 rounded-2xl hero-navy text-white text-sm font-bold">매거진 발행하기</button>
        </form>
      `);
      document.getElementById('col-write-form').addEventListener('submit', async e => {
        e.preventDefault();
        const sourceTitle = document.getElementById('cw-source-title').value.trim();
        const sourceUrl = document.getElementById('cw-source-url').value.trim();
        if (sourceTitle || sourceUrl) {
          let parsedUrl;
          try { parsedUrl = new URL(sourceUrl); } catch {}
          if (!sourceTitle || !parsedUrl || parsedUrl.protocol !== 'https:' ||
              sourceTitle.includes('|') || sourceTitle.includes('\\n') ||
              sourceTitle.length + parsedUrl.href.length > 480) {
            showToast('출처 이름과 https:// 원문 링크를 확인해 주세요');
            return;
          }
        }
        const colObj = {
          category: document.getElementById('cw-cat').value,
          title: document.getElementById('cw-title').value.trim(),
          summary: document.getElementById('cw-summary').value.trim(),
          content: [
            ...document.getElementById('cw-body').value.split('\n').map(v => v.trim()).filter(Boolean),
            ...(sourceTitle && sourceUrl ? ['[[source]]' + sourceTitle + '|' + sourceUrl] : [])
          ],
          author: '명진 트레이너',
          published_at: state.selectedDate
        };
        if (state.isLive && state.trainerPassword) {
          try {
            const res = await postRecords({ action: 'columnSave', password: state.trainerPassword, date: state.selectedDate, column: colObj });
            if (res?.status !== 'success') { showToast('칼럼 형식을 다시 확인해 주세요'); return; }
          } catch {
            showToast('칼럼 발행 중 오류가 발생했어요');
            return;
          }
        }
        state.columns.unshift(colObj);
        closeModal();
        showToast('새 매거진 칼럼이 발행되었어요!');
        renderAll();
      });
    }

    // --- Render Header & Nav ---
    let renderedHeaderKey;
    function renderHeader() {
      const hdr = document.getElementById('app-header');
      const today = getTodayKST();
      const headerKey = state.appMode === 'member'
        ? JSON.stringify([state.appMode, state.isLive, state.selectedDate, today,
          state.weekDays.map(day => [day.fullDate, state.workoutDays.includes(day.fullDate)])])
        : JSON.stringify([state.appMode, state.selectedDate, today]);
      if (renderedHeaderKey === headerKey) return;
      if (state.appMode === 'member') {
        hdr.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <div class="w-6 h-6 rounded-lg hero-navy flex items-center justify-center shadow-sm shrink-0">
                <svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
              </div>
              <span class="text-[15px] font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">FIT-CONNECT</span>
              ${state.isLive ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] whitespace-nowrap shrink-0">LIVE</span>' : '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-200 text-gray-600 whitespace-nowrap shrink-0">미리보기</span>'}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" id="btn-hdr-timer" class="tap-scale h-7 px-2 rounded-full bg-[#EFF6FF] text-[11px] font-bold text-[#1D4ED8] whitespace-nowrap shrink-0">⏱ 타이머</button>
              <button type="button" id="btn-coach-switch" class="tap-scale h-7 px-2.5 rounded-full bg-white text-[11px] font-bold text-[#4B5563] shadow-sm whitespace-nowrap shrink-0">코치</button>
              <button type="button" id="btn-ask-coach" class="tap-scale h-7 px-2.5 rounded-full bg-white text-[11px] font-bold text-[#1D4ED8] shadow-sm whitespace-nowrap shrink-0">질문</button>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2 mt-2.5 px-0.5">
            <button type="button" id="m-prev-week" class="tap-scale px-2.5 py-1 rounded-full bg-white text-[11px] font-bold text-[#4B5563] shadow-sm">‹ 지난주</button>
            <div class="flex items-center gap-1.5">
              <input id="m-date-picker" type="date" value="${state.selectedDate}" class="text-[12px] font-extrabold text-[#1E3A8A] bg-white px-2.5 py-1 rounded-full shadow-sm tabular-nums focus:outline-none" />
              ${state.selectedDate !== getTodayKST() ? '<button type="button" id="m-today-btn" class="tap-scale px-2 py-1 rounded-full bg-[#EFF6FF] text-[10px] font-extrabold text-[#1D4ED8]">오늘</button>' : ''}
            </div>
            <button type="button" id="m-next-week" class="tap-scale px-2.5 py-1 rounded-full bg-white text-[11px] font-bold text-[#4B5563] shadow-sm">다음주 ›</button>
          </div>
          <div class="grid grid-cols-7 gap-1 mt-2">
            ${state.weekDays.map(d => {
              const sel = d.fullDate === state.selectedDate;
              const worked = state.workoutDays.includes(d.fullDate);
              return `
                <button type="button" data-fdate="${d.fullDate}" class="day-btn tap-scale flex flex-col items-center py-1.5 rounded-2xl transition ${sel ? 'hero-navy text-white shadow-md' : 'text-[#4B5563] hover:bg-white'}">
                  <span class="text-[10px] font-medium ${sel ? 'text-white/75' : 'text-gray-400'}">${d.day}</span>
                  <span class="text-[13px] font-bold tabular-nums mt-0.5">${d.date}</span>
                  <span class="w-1 h-1 rounded-full mt-1 ${sel ? 'bg-[#60A5FA]' : (worked ? 'bg-[#14B8A6]' : 'bg-transparent')}"></span>
                </button>
              `;
            }).join('')}
          </div>
        `;
        const switchMemberDate = async newDate => {
          if (!newDate || newDate === state.selectedDate) return;
          closeModal();
          state.selectedDate = newDate;
          state.weekDays = buildWeekDays(state.selectedDate);
          if (state.isLive) {
            if (!applyCachedMemberData(newDate)) state.record = emptyDailyRecord();
            state.mealReadVerified = false;
            state.workoutReadVerified = false;
            state.loading = true;
            renderAll();
            await loadMemberDateData(newDate);
          } else {
            loadLocalMemberExtras();
            renderAll();
          }
        };
        hdr.querySelectorAll('.day-btn').forEach(btn => {
          btn.addEventListener('click', () => switchMemberDate(btn.dataset.fdate));
        });
        document.getElementById('m-prev-week').addEventListener('click', () => switchMemberDate(shiftDateStr(state.selectedDate, -7)));
        document.getElementById('m-next-week').addEventListener('click', () => switchMemberDate(shiftDateStr(state.selectedDate, 7)));
        document.getElementById('m-date-picker').addEventListener('change', e => switchMemberDate(e.target.value));
        const mToday = document.getElementById('m-today-btn');
        if (mToday) mToday.addEventListener('click', () => switchMemberDate(getTodayKST()));
        document.getElementById('btn-hdr-timer').addEventListener('click', openTimerModal);
        document.getElementById('btn-ask-coach').addEventListener('click', () => { state.memberTab = 'feedback'; renderAll(); });
        document.getElementById('btn-coach-switch').addEventListener('click', openTrainerLoginModal);
      } else {
        hdr.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <div class="w-6 h-6 rounded-lg hero-navy flex items-center justify-center shadow-sm shrink-0">
                <svg class="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
              </div>
              <span class="text-[15px] font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">FIT-CONNECT</span>
              <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#1E3A8A] text-white whitespace-nowrap shrink-0">COACH</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" id="btn-new-col" class="tap-scale h-7 px-2 rounded-full bg-[#EFF6FF] text-[11px] font-bold text-[#1D4ED8] whitespace-nowrap shrink-0">+ 칼럼</button>
              <button type="button" id="btn-back-member" class="tap-scale h-7 px-2 rounded-full bg-white text-[11px] font-bold text-[#4B5563] shadow-sm whitespace-nowrap shrink-0">회원 화면</button>
              <button type="button" id="btn-coach-logout" class="tap-scale h-7 px-2 rounded-full bg-gray-200/80 text-[10px] font-bold text-[#4B5563] whitespace-nowrap shrink-0">로그아웃</button>
            </div>
          </div>
          <div class="flex items-center justify-between gap-2 mt-2.5">
            <div class="flex items-center gap-1">
              <button type="button" id="c-prev-day" class="tap-scale px-2.5 py-1 rounded-full bg-white text-[11px] font-bold text-[#4B5563] shadow-sm">‹ 전날</button>
              <button type="button" id="c-next-day" class="tap-scale px-2.5 py-1 rounded-full bg-white text-[11px] font-bold text-[#4B5563] shadow-sm">다음날 ›</button>
            </div>
            <div class="flex items-center gap-1.5">
              <input id="c-date-picker" type="date" value="${state.selectedDate}" class="text-[12px] font-extrabold text-[#1E3A8A] bg-white px-3 py-1 rounded-full shadow-sm tabular-nums focus:outline-none" />
              ${state.selectedDate !== getTodayKST() ? '<button type="button" id="c-today-btn" class="tap-scale px-2.5 py-1 rounded-full bg-[#EFF6FF] text-[11px] font-extrabold text-[#1D4ED8]">오늘</button>' : ''}
            </div>
          </div>
        `;
        document.getElementById('btn-new-col').addEventListener('click', openColumnWriteModal);
        document.getElementById('btn-back-member').addEventListener('click', async () => {
          state.appMode = 'member';
          renderAll();
          if (state.isLive && (state.session || state.token)) {
            state.mealReadVerified = false;
            state.workoutReadVerified = false;
            state.loading = true;
            renderAll();
            await loadMemberDateData(state.selectedDate);
          }
        });
        document.getElementById('c-prev-day').addEventListener('click', () => selectCoachDate(shiftDateStr(state.selectedDate, -1)));
        document.getElementById('c-next-day').addEventListener('click', () => selectCoachDate(shiftDateStr(state.selectedDate, 1)));
        document.getElementById('c-date-picker').addEventListener('change', e => selectCoachDate(e.target.value));
        const cToday = document.getElementById('c-today-btn');
        if (cToday) cToday.addEventListener('click', () => selectCoachDate(getTodayKST()));

        document.getElementById('btn-coach-logout').addEventListener('click', async () => {
          if(coachQuickSession.busy||coachQuickSession.pending?.running){showToast('일지 처리 또는 영상 전송이 끝난 뒤 로그아웃해 주세요.');return;}
          try {
            const {loadQuickWorkspace,clearQuickWorkspace}=await import('/fit-coach-quick-register.mjs?v=20261230-capture-faststart');
            await loadQuickWorkspace(coachQuickSession);
            if((coachQuickSession.value||coachQuickSession.pending)&&!confirm('로그아웃하면 이 기기의 미등록 임시 일지와 영상이 삭제됩니다. 계속할까요?'))return;
            if(!await clearQuickWorkspace(coachQuickSession)){if(!confirm('기기 임시 기록을 지우지 못했어요. 그래도 로그아웃할까요? 다른 사람과 공유하는 기기라면 브라우저 사이트 데이터도 삭제해 주세요.'))return;coachQuickSession.revoked=true;coachQuickSession.releaseWorkspace?.();}
          }catch(error){showToast(error.message||'임시 기록 확인 실패');return;}
          coachLoginVersion++;
          coachQuickSession = {};
          try { await postRecords({action:'coachLogout'}); } catch {}
          state.trainerPassword = '';
          try {
            localStorage.removeItem('fit_coach_pw_v2');
            localStorage.removeItem('fit_coach_auto_v1');
            localStorage.removeItem(coachJournalNoticeKey);
            for(const storage of [localStorage,sessionStorage]){
              for(let index=storage.length-1;index>=0;index--){
                const key=storage.key(index);
                if(key?.startsWith('fit_coach_text_draft_v1_')||key?.startsWith('fit_coach_routine_draft_v1_'))storage.removeItem(key);
              }
            }
          } catch {}
          state.appMode = 'member';
          showToast('코치 로그인이 해제되었어요');
          renderAll();
        });
      }
      renderedHeaderKey = headerKey;
    }

    // Device-local unread hint, not a server-side read receipt.
    function trainerMemoSignature() {
      const messages = (state.record?.memos || []).filter(m => m.from === 'trainer');
      const last = messages[messages.length - 1];
      const notes = [state.record?.headerMessage,state.record?.feedback?.workout,state.record?.feedback?.diet,...['breakfast','lunch','dinner','snack'].map(k=>state.record?.mealFeedback?.[k])].map(v=>String(v||'').trim());
      if (!last && !notes.some(Boolean)) return '';
      // Persist only a compact fingerprint, never the member's message text.
      const source = JSON.stringify([notes,last?.id||'',last?.time||'',last?.text||'']);
      let hash = 2166136261;
      for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
      return (hash >>> 0).toString(36);
    }
    function feedbackSeenKey() {
      return 'fit_feedback_seen_v2_' + encodeURIComponent(state.memberName || '') + '_' + state.selectedDate;
    }
    function hasUnreadFeedback() {
      const signature = trainerMemoSignature();
      if (!signature || state.appMode !== 'member') return false;
      try { return localStorage.getItem(feedbackSeenKey()) !== signature; } catch { return false; }
    }
    function markFeedbackSeen() {
      const signature = trainerMemoSignature();
      if (!signature) return;
      try { localStorage.setItem(feedbackSeenKey(), signature); } catch {}
    }
    let renderedNavKey;
    function renderBottomNav() {
      const nav = document.getElementById('bottom-nav');
      const showQuickAction = state.appMode === 'member' && !state.loading && !state.dayReadError;
      document.getElementById('member-fab-wrap').style.display = showQuickAction ? 'flex' : 'none';
      const unread = state.appMode === 'member' && hasUnreadFeedback();
      const navKey = state.appMode === 'member' ? `member:${state.memberTab}:${unread}:${showQuickAction}` : `coach:${state.coachTab}`;
      if (renderedNavKey === navKey) return;
      if (state.appMode === 'member') {
        nav.className = 'fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-white/95 backdrop-blur-xl border-t border-gray-200/70 grid grid-cols-5 px-2 pt-2 pb-3 fit-member-nav' + (showQuickAction ? ' fit-has-quick-action' : '');
        const tabs = [
          { id: 'report', label: '홈', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
          { id: 'lesson', label: '운동일지', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4' },
          { id: 'diet', label: '식단', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
          { id: 'body', label: '성장', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
          { id: 'feedback', label: '메모', icon: 'M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z' }
        ];
        nav.innerHTML = tabs.map(t => {
          const act = state.memberTab === t.id;
          return `<button type="button" data-tab="${t.id}" aria-current="${act ? 'page' : 'false'}" class="m-nav-btn tap-scale flex flex-col items-center justify-center py-0.5 ${act ? 'text-[#1D4ED8]' : 'text-[#9CA3AF]'}"><svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="${act ? '2.3' : '1.7'}" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${t.icon}"/></svg><span class="text-[10px] mt-1 ${act ? 'font-bold' : 'font-medium'}">${t.label}${t.id === "feedback" && unread ? " •" : ""}</span></button>`;
        }).join('');
        nav.querySelectorAll('.m-nav-btn').forEach(b => b.addEventListener('click', () => { if (state.memberTab === b.dataset.tab) return; state.fabOpen = false; state.memberTab = b.dataset.tab; if(state.memberTab==='lesson'&&state.lessonView==='today')state.lessonView=(state.record.routines||[]).some(r=>r.routineType==='homework')?'personal':'pt'; if(state.memberTab === 'feedback') markFeedbackSeen(); renderAll(); window.scrollTo({ top: 0, behavior: 'instant' }); }));
      } else {
        nav.className = 'fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 bg-white/95 backdrop-blur-xl border-t border-gray-200/70 grid grid-cols-2 px-6 pt-2 pb-3';
        const tabs = [
          { id: 'coaching', label: '오늘의 코칭', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2m-6 9l2 2 4-4' },
          { id: 'members', label: '회원 · 매거진', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z' }
        ];
        nav.innerHTML = tabs.map(t => {
          const act = state.coachTab === t.id;
          return `<button type="button" data-tab="${t.id}" aria-current="${act ? 'page' : 'false'}" class="c-nav-btn tap-scale flex flex-col items-center justify-center py-0.5 ${act ? 'text-[#1D4ED8]' : 'text-[#9CA3AF]'}"><svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="${act ? '2.3' : '1.7'}" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${t.icon}"/></svg><span class="text-[11px] mt-1 ${act ? 'font-extrabold' : 'font-medium'}">${t.label}</span></button>`;
        }).join('');
        nav.querySelectorAll('.c-nav-btn').forEach(b => b.addEventListener('click', () => { if (state.coachTab === b.dataset.tab) return; state.coachTab = b.dataset.tab; renderAll(); window.scrollTo({ top: 0, behavior: 'instant' }); }));
      }
      renderedNavKey = navKey;
    }


    // FIT-CONNECT coach-assessed movement / four-week report
    const FIT_MOVE_FIELDS=[['breathing','호흡·복압'],['thoracic','흉추 움직임'],['hip','고관절 움직임'],['squat','스쿼트 패턴'],['shoulder','어깨 움직임']];
    const FIT_MOVE_LEVEL=['미평가','관찰 필요','진행 중','안정적'];
    // Rating anchors are observational, not validated diagnoses.
    const FIT_MOVE_CRITERIA={
      breathing:'동일한 호흡 과제에서 흉곽·복부의 협응과 몸통 유지',
      thoracic:'같은 회전·신전 과제에서 허리의 과도한 보상 없이 수행',
      hip:'같은 굴곡·회전 과제에서 골반 위치와 움직임 유지',
      squat:'같은 깊이·속도·부하에서 균형과 반복의 일관성',
      shoulder:'같은 팔 들기 과제에서 몸통 보상과 좌우 움직임 관찰'
    };
    const FIT_LEVEL_DESC='1 관찰 필요: 과제 수행이 반복적으로 흔들림 · 2 진행 중: 코치의 지시로 조절 가능 · 3 안정적: 지시 없이 같은 조건에서 반복 가능';
    function fitAssessmentAuth(coach){return coach?{password:state.trainerPassword}:state.session?{session:state.session}:{token:state.token};}
    async function fitHydrateDiaryWeight(root,member,date,coach=false){
      if(!root||!state.isLive||state.dayReadError||(!coach&&state.loading))return;
      try{
        const result=await postRecords({action:'weightList',member,date,days:1,...fitAssessmentAuth(coach)});
        if(!root.isConnected)return;
        if(result.status!=='success')throw Error();
        const record=result.records?.find(r=>r.recorded_on===date);
        root.textContent=record&&Number.isFinite(Number(record.weight_kg))?Number(record.weight_kg).toFixed(1)+' kg':'기록 없음';
      }catch{if(root.isConnected)root.textContent='조회 실패 · 다시 열어 주세요';}
    }
    async function fitOpenWeight(member,coach=false,anchor=getTodayKST(),onChange){
      if(!state.isLive){showToast('운영 링크에서만 기록할 수 있어요');return;}
      const auth=fitAssessmentAuth(coach);
      openModal(coach?member+' · 체중 기록':'체중 기록','<div id="fit-weight-panel" class="space-y-3">불러오는 중…</div>');
      const root=document.getElementById('fit-weight-panel');
      try{
        const {renderWeightPanel}=await import('/fit-weight.mjs?v=20261213-proportion');
        if(root?.isConnected)await renderWeightPanel(root,(action,payload)=>postRecords({action,member,date:anchor,...auth,...payload}),anchor,coach,onChange);
      }catch{if(root?.isConnected)root.textContent='불러오지 못했어요. 다시 열어 주세요.';}
    }
    async function fitAssessmentReport(member,coach){
      if(!state.isLive){showToast('운영 링크에서만 평가 기록을 볼 수 있어요');return;}
      openModal('4주 변화 리포트','<div class="h-40 skeleton rounded-xl"></div>');
      try{
        const res=await postRecords({action:'assessmentList',member,date:state.selectedDate,...fitAssessmentAuth(coach)});
        if(res.status!=='success')throw Error(res.code||'조회 실패');
        const rows=res.assessments||[],sum=res.summary||{},cur=rows[0],old=rows.find(x=>cur&&x.assessed_on<=shiftDateStr(cur.assessed_on,-28))||rows[1];
        const scores=rows.length?FIT_MOVE_FIELDS.filter(([key])=>Number.isInteger(cur.scores?.[key])&&cur.scores[key]>0).map(([key,label])=>{
          const c=cur.scores[key],p=old?.scores?.[key],comparable=Number.isInteger(p)&&p>0;
          const result=comparable?(c>p?' · 관찰 등급 상승':c<p?' · 재확인 필요':' · 유지'):' · 첫 평가';
          return '<div class="space-y-1.5"><div class="flex justify-between gap-2"><span class="text-[12px] font-bold">'+label+'</span><span class="text-[11px] text-[#475569]">'+(comparable?FIT_MOVE_LEVEL[p]+' → ':'')+FIT_MOVE_LEVEL[c]+'</span></div>'+
            '<p class="text-[10px] text-[#64748B]">'+escapeHtml(FIT_MOVE_CRITERIA[key])+result+'</p>'+
            (comparable?'<div class="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden"><div class="h-full bg-[#94A3B8]" style="width:'+(p/3*100)+'%"></div></div>':'')+
            '<div class="h-2 bg-[#E2E8F0] rounded-full overflow-hidden"><div class="h-full bg-[#2563EB]" style="width:'+(c/3*100)+'%"></div></div></div>';
        }).join(''):'<p class="text-[12px] text-[#64748B]">첫 움직임 평가 후 변화가 표시됩니다.</p>';
        const assessedCount=cur?Object.values(cur.scores||{}).filter(v=>Number.isInteger(v)&&v>0).length:0;
        const assessmentHtml=assessedCount?scores:'<p class="text-[12px] text-[#64748B]">평가 항목이 등록되지 않았어요.</p>';
        const linked=rows.flatMap(r=>(Array.isArray(r.video_ids)?r.video_ids:[]).map(id=>({id,day:r.assessed_on})));
        const videos=linked.filter((x,i)=>linked.findIndex(y=>y.id===x.id)===i).slice(0,4);
        const videoHtml=videos.length?'<div class="grid grid-cols-2 gap-2">'+videos.map((v,i)=>
          '<div class="p-2 bg-[#F4F6F9] rounded-xl space-y-2"><span class="text-[11px] text-[#475569]">'+escapeHtml(v.day)+'</span><button type="button" class="fit-assess-play w-full rounded-lg bg-[#DBEAFE] text-[#1E3A8A] py-2 text-[12px] font-bold" data-id="'+escapeHtml(v.id)+'" data-target="fit-assess-video-'+i+'">▶ 영상 비교</button><div id="fit-assess-video-'+i+'"></div></div>').join('')+'</div>':'<p class="text-[12px] text-[#64748B]">연결된 평가 영상이 아직 없어요.</p>';
        const exerciseComparisons=Array.isArray(res.exerciseComparisons)?res.exerciseComparisons:[];
        const exerciseHtml=exerciseComparisons.length?exerciseComparisons.map(ex=>{
          const delta=Number(ex.changeKg)||0;
          const status=delta===0?'동일':(delta>0?'+':'')+delta+'kg';
          return '<div class="flex items-center justify-between gap-2 py-2 border-b border-[#F1F5F9]"><div class="min-w-0"><p class="text-[12px] font-bold text-[#0F172A]">'+escapeHtml(ex.name)+'</p><p class="text-[11px] text-[#64748B]">동일 '+ex.reps+'회 조건 · '+ex.previousWeight+'kg → '+ex.currentWeight+'kg</p></div><span class="text-[12px] font-extrabold '+(delta>0?'text-[#047857]':delta<0?'text-[#B45309]':'text-[#64748B]')+'">'+status+'</span></div>';
        }).join(''):'<p class="text-[12px] text-[#64748B]">같은 운동·반복 조건에서 비교할 중량 기록이 아직 충분하지 않아요.</p>';
        const prevSum=res.previousSummary||{};
        const stat=(label,key,unit)=>{
          const n=Number(sum[key])||0,p=Number(prevSum[key])||0,diff=n-p;
          const delta=diff===0?'변화 없음':(diff>0?'+':'')+diff+unit+' 전기간 대비';
          return '<div class="bg-[#EFF6FF] rounded-xl p-2.5 text-center"><p class="text-[10px] text-[#475569]">'+label+'</p><p class="text-[19px] font-extrabold text-[#1E3A8A] mt-1">'+n+'<span class="text-[10px]">'+unit+'</span></p><p class="text-[10px] text-[#475569] mt-1">이전 '+p+unit+'</p><p class="text-[10px] font-bold '+(diff>0?'text-[#047857]':diff<0?'text-[#B45309]':'text-[#64748B]')+'">'+delta+'</p></div>';
        };
        openModal(escapeHtml(member)+' · 4주 변화 리포트',
          '<div class="space-y-4"><div class="hero-navy text-white p-4 rounded-2xl"><p class="text-[11px] text-white/75">FIT-CONNECT PROGRESS REPORT</p><h3 class="text-[20px] font-extrabold mt-1">나의 4주 변화</h3><p class="text-[12px] text-white/80 mt-1">'+escapeHtml(res.range?.start||'')+' ~ '+escapeHtml(res.range?.end||'')+'</p></div>'+
          '<div class="grid grid-cols-3 gap-2">'+stat('운동 기록','workoutDays','일')+stat('식단 기록','dietDays','일')+stat('완료 세트','completedSets','세트')+'</div>'+
          '<p class="text-[11px] text-[#64748B]">직전 28일과 최근 28일의 실제 저장 기록을 비교했습니다. 기록이 없으면 0으로 표시하며, 출석률이나 신체 능력 향상을 뜻하지 않습니다.</p>'+
          '<section class="border border-[#DBEAFE] rounded-2xl p-4 space-y-2"><h4 class="text-[15px] font-extrabold">운동 중량 기록 비교</h4>'+exerciseHtml+'<p class="text-[11px] leading-relaxed text-[#64748B]">같은 이름의 운동, 같은 반복 횟수일 때만 최고 기록 중량을 비교합니다. 중량 증가가 곧바로 근력 향상 전체를 의미하지는 않습니다. 동일한 가동범위와 수행 조건을 함께 확인해 주세요.</p></section>'+
          '<section class="border border-[#DBEAFE] rounded-2xl p-4 space-y-3"><h4 class="text-[15px] font-extrabold">움직임 평가 변화</h4><p class="text-[11px] text-[#64748B]">'+escapeHtml(cur?.assessed_on||'평가 전')+(old?' · 비교일 '+escapeHtml(old.assessed_on):'')+'</p>'+assessmentHtml+
          '<p class="text-[11px] leading-relaxed text-[#64748B]">코치의 동일 기준 관찰 기록으로, 의료적 진단이나 객관적 건강 점수는 아닙니다.</p></section>'+
          '<section class="border border-[#DBEAFE] rounded-2xl p-4 space-y-2"><h4 class="text-[15px] font-extrabold">신명진 코치의 피드백</h4><p class="text-[13px] whitespace-pre-line leading-relaxed">'+escapeHtml(cur?.note||'첫 평가 후 코치의 메모가 표시됩니다.')+'</p><p class="text-[12px] font-bold text-[#1D4ED8] pt-2">다음 4주 목표</p><p class="text-[13px] whitespace-pre-line">'+escapeHtml(cur?.goal||'평가 후 설정됩니다.')+'</p></section>'+
          '<section class="border border-[#DBEAFE] rounded-2xl p-4 space-y-2"><h4 class="text-[15px] font-extrabold">운동 영상 비교</h4>'+videoHtml+'</section>'+
          (coach?'<button id="fit-assess-edit" class="w-full py-3 rounded-xl hero-navy text-white font-bold">움직임 평가 작성</button>':'')+'</div>');
        document.getElementById('fit-assess-edit')?.addEventListener('click',()=>fitOpenCoachAssessment(member));
        document.querySelectorAll('.fit-assess-play').forEach(btn=>btn.addEventListener('click',async()=>{
          const dest=document.getElementById(btn.dataset.target);
          if(!dest)return;
          dest.textContent='영상 연결 중…';
          try{
            const url=await resolvePlayableVideoUrl(btn.dataset.id,fitAssessmentAuth(coach),member);
            if(!url)throw Error('재생 URL 없음');
            const video=document.createElement('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.className='w-full rounded-xl';video.src=url;
            dest.replaceChildren(video);
          }catch(err){dest.textContent='재생 실패: '+(err.message||'오류');}
        }));
      }catch(err){
        openModal('4주 변화 리포트','<div class="p-4 text-[13px] text-red-700">불러오지 못했어요: '+escapeHtml(err.message||'오류')+'</div>');
      }
    }
    async function fitOpenCoachAssessment(member){
      if(state.appMode!=='coach'||!state.trainerPassword){showToast('코치 모드에서 열어 주세요');return;}
      openModal('움직임 평가','<div class="h-40 skeleton rounded-xl"></div>');
      try{
        const [res,vres]=await Promise.all([
          postRecords({action:'assessmentList',member,date:state.selectedDate,...fitAssessmentAuth(true)}),
          postRecords({action:'directVideoList',member,date:state.selectedDate,...fitAssessmentAuth(true)}).catch(()=>({videos:[]}))
        ]);
        if(res.status!=='success')throw Error(res.code||'조회 실패');
        const prev=(res.assessments||[]).find(x=>x.assessed_on===state.selectedDate);
        const videoOptions='<option value="">영상 선택 안 함</option>'+(vres.videos||[]).filter(v=>String(v.id||'').startsWith('direct:')).slice(0,60).map(v=>
          '<option value="'+escapeHtml(v.id)+'">'+escapeHtml((v.createdAt||'').slice(0,10)+' '+(v.name||'운동 영상'))+'</option>').join('');
        openModal(escapeHtml(member)+' · 움직임 평가',
          '<div class="space-y-3"><p class="p-3 bg-[#EFF6FF] rounded-xl text-[12px] text-[#475569]">동작의 안정성을 코치가 관찰해 기록합니다. 진단 점수가 아닙니다.</p>'+
          '<label class="text-[12px] font-bold">평가 날짜</label><input id="fit-as-day" type="date" value="'+escapeHtml(state.selectedDate)+'" class="w-full p-3 rounded-xl border border-[#CBD5E1]"/>'+
          '<p class="text-[11px] text-[#64748B]">아래 5개 중 회원에게 필요한 2~3개만 체크하세요. 같은 동작·속도·부하 조건으로 재평가합니다.</p>'+
          '<p class="text-[11px] text-[#475569]">'+FIT_LEVEL_DESC+'</p>'+
          FIT_MOVE_FIELDS.map(([key,label],i)=>{
            const selected=Object.prototype.hasOwnProperty.call(prev?.scores||{},key);
            const initial=prev?selected:(i===0||i===2||i===3);
            return '<div class="fit-as-row rounded-xl border border-[#E2E8F0] p-3 space-y-2">'+
              '<label class="flex items-center gap-2"><input type="checkbox" class="fit-as-use w-4 h-4" data-field="'+key+'" '+(initial?'checked':'')+'/><span class="text-[13px] font-bold">'+label+'</span></label>'+
              '<p class="text-[11px] text-[#64748B]">'+escapeHtml(FIT_MOVE_CRITERIA[key])+'</p>'+
              '<div class="grid grid-cols-3 gap-1">'+
              [1,2,3].map(level=>'<label class="flex items-center justify-center gap-1 text-[11px] rounded-lg py-2 bg-[#F4F6F9]"><input type="radio" name="fit-as-'+key+'" class="fit-as-score" data-field="'+key+'" value="'+level+'" '+((prev?.scores?.[key]||2)===level?'checked':'')+'/>'+FIT_MOVE_LEVEL[level]+'</label>').join('')+
              '</div></div>';
          }).join('')+
          '<label class="block text-[13px] font-bold">코치 평가 메모</label><textarea id="fit-as-note" maxlength="1500" rows="4" class="w-full p-3 rounded-xl border border-[#CBD5E1]" placeholder="동작의 관찰 내용과 변화">'+escapeHtml(prev?.note||'')+'</textarea>'+
          '<label class="block text-[13px] font-bold">다음 4주 목표</label><textarea id="fit-as-goal" maxlength="500" rows="2" class="w-full p-3 rounded-xl border border-[#CBD5E1]" placeholder="다음 수업에서 확인할 목표">'+escapeHtml(prev?.goal||'')+'</textarea>'+
          '<label class="block text-[13px] font-bold">기존 운동 영상 연결 (선택)</label><select class="fit-as-video w-full p-3 rounded-xl bg-[#F4F6F9]">'+videoOptions+'</select><select class="fit-as-video w-full p-3 rounded-xl bg-[#F4F6F9]">'+videoOptions+'</select>'+
          '<button id="fit-as-save" class="w-full py-3.5 rounded-xl hero-navy text-white font-bold">평가 저장</button><button id="fit-as-report" class="w-full py-3 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] font-bold">변화 리포트 보기</button></div>');
        document.querySelectorAll('.fit-as-video').forEach((el,i)=>{el.value=(prev?.video_ids||[])[i]||'';});
        const updateAssessmentSelections=()=>{
          const checked=[...document.querySelectorAll('.fit-as-use:checked')];
          document.querySelectorAll('.fit-as-row').forEach(row=>{
            const enabled=row.querySelector('.fit-as-use')?.checked;
            row.querySelectorAll('.fit-as-score').forEach(r=>{r.disabled=!enabled;});
            row.classList.toggle('opacity-50',!enabled);
          });
          const save=document.getElementById('fit-as-save');
          if(save)save.textContent='평가 저장 ('+checked.length+'/3)';
        };
        document.querySelectorAll('.fit-as-use').forEach(el=>el.addEventListener('change',()=>{
          if(document.querySelectorAll('.fit-as-use:checked').length>3){
            el.checked=false;showToast('핵심 항목은 최대 3개까지 선택해 주세요');
          }
          updateAssessmentSelections();
        }));
        updateAssessmentSelections();
        document.getElementById('fit-as-report')?.addEventListener('click',()=>fitAssessmentReport(member,true));
        document.getElementById('fit-as-save')?.addEventListener('click',async()=>{
          const btn=document.getElementById('fit-as-save'),scores={};
          document.querySelectorAll('.fit-as-use:checked').forEach(el=>{
            const selected=document.querySelector('input.fit-as-score[name="fit-as-'+el.dataset.field+'"]:checked');
            if(selected)scores[el.dataset.field]=Number(selected.value);
          });
          const video_ids=[...new Set([...document.querySelectorAll('.fit-as-video')].map(el=>el.value).filter(Boolean))];
          const assessed_on=document.getElementById('fit-as-day').value;
          const note=document.getElementById('fit-as-note').value,goal=document.getElementById('fit-as-goal').value;
          if(!assessed_on||!note.trim()){showToast('날짜와 평가 메모를 입력해 주세요');return;}
          if(Object.keys(scores).length<2||Object.keys(scores).length>3){showToast('평가 항목을 2~3개 선택해 주세요');return;}
          btn.disabled=true;btn.textContent='저장 중…';
          try{
            const saved=await postRecords({action:'assessmentSave',member,date:state.selectedDate,assessed_on,scores,note,goal,video_ids,...fitAssessmentAuth(true)});
            if(saved.status!=='success')throw Error(saved.code||'저장 오류');
            showToast('움직임 평가 저장 완료 ✓');
            await fitAssessmentReport(member,true);
          }catch(err){showToast('평가 저장 실패: '+(err.message||'오류'));btn.disabled=false;btn.textContent='평가 저장';}
        });
      }catch(err){openModal('움직임 평가','<p class="p-4 text-red-700">평가를 불러오지 못했어요: '+escapeHtml(err.message||'오류')+'</p>');}
    }

    // --- Member View ---
    function renderWaterWidget(ds) {
      const cups = Math.min(8, Math.floor(ds.water / 250));
      const waterPct = Math.min(100, Math.round((ds.water / 2000) * 100));
      const waterTip = cups >= 8
        ? '일일 권장 수분(2L) 충족 — 근섬유 회복과 체내 노폐물 대사에 최적의 상태입니다.'
        : (cups >= 4
          ? '충분한 수분 섭취는 나트륨 배출을 도와 부종을 줄이고, 가짜 허기를 완화하는 데 효과적입니다.'
          : '근육 내 수분 보유량이 떨어지면 퍼포먼스와 회복 속도가 함께 저하됩니다. (부종·가짜 허기 예방)');
      return `
        <section class="bg-white rounded-[24px] p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h2 class="text-[16px] font-bold text-[#111827]">오늘 수분 채우기</h2>
              <p class="text-[12px] text-[#6B7280] mt-0.5 tabular-nums">${(ds.water / 1000).toFixed(2)}L / 2.0L (${waterPct}%)</p>
            </div>
            <button type="button" id="btn-water-minus" class="tap-scale px-2.5 py-1.5 rounded-xl bg-[#F4F6F9] text-[#4B5563] text-[11px] font-bold">-250ml</button>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <button type="button" data-wml="250" class="w-add-btn tap-scale py-2 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-extrabold">💧 +250ml <span class="font-medium opacity-75">1컵</span></button>
            <button type="button" data-wml="500" class="w-add-btn tap-scale py-2 rounded-xl card-blue text-white text-[12px] font-extrabold shadow-sm">💧 +500ml <span class="font-medium opacity-85">1병</span></button>
            <button type="button" data-wml="1000" class="w-add-btn tap-scale py-2 rounded-xl card-teal text-white text-[12px] font-extrabold shadow-sm">💧 +1L <span class="font-medium opacity-85">텀블러</span></button>
          </div>
          <div class="grid grid-cols-8 gap-1.5">
            ${Array.from({ length: 8 }).map((_, i) => `
              <div class="h-3 rounded-full transition-all duration-300 ${i < cups ? 'bg-[#3B82F6]' : 'bg-[#EFF6FF]'}"></div>
            `).join('')}
          </div>
          <div class="w-full h-1.5 rounded-full bg-[#F4F6F9] overflow-hidden">
            <div class="h-full card-teal transition-all duration-300" style="width:${waterPct}%"></div>
          </div>
          <p class="text-[12px] text-[#1D4ED8] bg-[#EFF6FF] px-3 py-2 rounded-xl font-medium leading-snug">${waterTip}</p>
        </section>
      `;
    }

    const MEMBER_VIDEO_BODY_PARTS = [
      ['하체', /하체|스쿼트|런지|레그프레스|레그컬|레그익스텐션|힙쓰러스트|힙스러스트|힙어브덕션|루마니안데드리프트|데드리프트|deadlift|스텝업|squat|lunge|legpress|legcurl|hipthrust/],
      ['어깨', /어깨|숄더프레스|밀리터리프레스|오버헤드프레스|사이드레터럴|레터럴레이즈|프론트레이즈|리어델트|페이스풀|shoulderpress|overheadpress|lateralraise/],
      ['등', /랫풀다운|렛풀다운|풀다운|랫풀|풀업|친업|시티드로우|바벨로우|덤벨로우|케이블로우|티바로우|원암로우|로우머신|^등(?:운동)?$|^로우$|latpulldown|pullup|chinup|cablerow|barbellrow|dumbbellrow/],
      ['가슴', /가슴|벤치프레스|체스트프레스|펙덱|푸시업|푸쉬업|케이블플라이|덤벨플라이|^벤치$|benchpress|chestpress|pushup|pecdeck/],
      ['팔', /이두|삼두|바이셉|트라이셉|해머컬|덤벨컬|바벨컬|케이블컬|프리처컬|푸시다운|푸쉬다운|스컬크러셔|^팔(?:운동)?$|bicep|tricep|hammercurl|pushdown/],
      ['복근', /복근|플랭크|크런치|데드버그|레그레이즈|러시안트위스트|행잉니레이즈|abwheel|plank|crunch|deadbug|legraise/]
    ];

    function getMemberVideoDate(createdAt) {
      const timestamp = Date.parse(createdAt);
      return Number.isFinite(timestamp) ? new Date(timestamp + 9 * 3600000).toISOString().slice(0, 10) : '';
    }

    function getMemberVideoCategory(exercise) {
      const name = String(exercise || '').toLowerCase().replace(/[\s_-]/g, '');
      const matches = MEMBER_VIDEO_BODY_PARTS.filter(([, pattern]) => pattern.test(name));
      return matches.length === 1 ? matches[0][0] : '미분류';
    }

    function memberVideoExerciseKey(name) {
      const key = String(name || '').normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g, '');
      const aliases = EXERCISE_VIDEO_ALIASES.find(names => names.includes(key));
      return aliases ? aliases[0] : key;
    }

    function renderMemberVideoLibrary() {
      if (!state.directVideos.length) return '';
      const { part, videoLimit } = state.memberVideoView;
      const exercises = new Map();
      for (const entry of [...Object.values(state.exerciseLibrary || {}), ...(state.record?.routines || [])]) {
        const id = entry.videoId || entry.demoKey;
        if (id && entry.name) exercises.set(id, entry.name);
      }
      const seen = new Set();
      const videos = state.directVideos.filter(video => video?.id && !seen.has(video.id) && seen.add(video.id)).map(video => {
        const question = String(video.question || '').trim();
        const generic = /^(?:회원\s*)?(?:자세\s*(?:체크|확인)\s*영상|운동\s*영상|영상)$/u.test(question);
        const exerciseName = exercises.get(video.id) || (!generic && /^[\p{L}\p{N}\s()·/-]{1,60}$/u.test(question) ? question : '');
        const name = exerciseName || video.name || '운동 영상';
        return { ...video, uploadDay: getMemberVideoDate(video.createdAt),
          exerciseName: name, groupKey: exerciseName ? memberVideoExerciseKey(exerciseName) : '',
          bodyPart: getMemberVideoCategory(exerciseName) };
      }).sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
      const byPart = new Map();
      for (const video of videos) {
        if (!byPart.has(video.bodyPart)) byPart.set(video.bodyPart, []);
        byPart.get(video.bodyPart).push(video);
      }
      const renderRows = (list, limit = list.length) => `
        <div class="space-y-2">
          ${list.slice(0, limit).map(v => `
            <div class="p-3 rounded-xl bg-[#EFF6FF] flex items-center justify-between gap-2">
              <button type="button" data-dvid="${escapeHtml(v.id)}" data-dvname="${escapeHtml(v.exerciseName || '운동 영상')}" data-dvexercise="${escapeHtml(v.exerciseName || '')}" data-dvfb="${escapeHtml(v.feedback || v.question || '')}" class="dv-play-btn tap-scale flex-1 min-w-0 text-left flex items-center justify-between gap-2">
                <span class="min-w-0">
                  <span class="block truncate text-[13px] font-bold text-[#111827]">${escapeHtml(v.exerciseName || '운동 영상')}</span>
                  ${v.uploadDay ? `<span class="block text-[11px] text-[#475569]">${escapeHtml(v.uploadDay)}</span>` : ''}
                  ${v.feedback ? `<span class="block truncate text-[11px] font-semibold text-[#0F766E]">코치 피드백: ${escapeHtml(v.feedback)}</span>` : (v.question && v.question !== v.exerciseName ? `<span class="block truncate text-[11px] text-[#475569]">${escapeHtml(v.question)}</span>` : '')}
                </span>
                <span class="shrink-0 rounded-full card-blue px-3 py-1.5 text-[11px] font-extrabold text-white">재생 ▶</span>
              </button>
              ${state.trainerPassword ? `<button type="button" data-dvdelid="${escapeHtml(v.id)}" class="dv-del-btn shrink-0 rounded-full bg-red-50 px-2.5 py-1.5 text-[11px] font-extrabold text-red-600">삭제</button>` : ''}
            </div>`).join('')}
          ${list.length > limit ? '<button type="button" data-video-more="videos" class="w-full rounded-xl bg-[#F4F6F9] py-2 text-[12px] font-bold text-[#1D4ED8]">영상 더 보기</button>' : ''}
        </div>`;
      const labels = [...MEMBER_VIDEO_BODY_PARTS.map(([label]) => label), '미분류'];
      const partVideos = part === 'all' || part === 'recent' || !part ? videos : (byPart.get(part) || []);
      const groups = new Map();
      for (const video of partVideos) {
        const key = video.groupKey;
        if (!groups.has(key)) {
          const aliases = EXERCISE_VIDEO_ALIASES.find(names => names[0] === key);
          groups.set(key, { name: aliases ? aliases[0] : key ? video.exerciseName : '종목 미확인 영상', videos: [] });
        }
        groups.get(key).videos.push(video);
      }
      const sortedGroups = [...groups.entries()].sort(([a, x], [b, y]) => !a ? 1 : !b ? -1 : x.name.localeCompare(y.name, 'ko'));
      const renderGroups = () => `
        <div class="space-y-2">
          ${sortedGroups.slice(0, videoLimit).map(([key, group]) => `
            <details class="rounded-xl bg-[#F4F6F9] p-3" data-video-exercise="${escapeHtml(key)}">
              <summary class="cursor-pointer text-[13px] font-bold text-[#111827]">
                ${escapeHtml(group.name)} <span class="text-[12px] font-semibold text-[#475569]">· ${group.videos.length}개</span>
                ${group.videos[0]?.uploadDay ? `<span class="block pl-4 text-[11px] font-medium text-[#475569]">최근 ${escapeHtml(group.videos[0].uploadDay)}</span>` : ''}
              </summary>
              <div class="mt-2">${renderRows(group.videos)}</div>
            </details>`).join('')}
          ${sortedGroups.length > videoLimit ? '<button type="button" data-video-more="groups" class="w-full rounded-xl bg-[#F4F6F9] py-2 text-[12px] font-bold text-[#1D4ED8]">종목 더 보기</button>' : ''}
        </div>`;
      return `
        <section class="bg-white rounded-[24px] p-5 space-y-3" aria-label="운동 영상">
          <h3 class="text-[15px] font-bold text-[#111827]">운동 영상 <span class="text-[12px] text-[#475569]">${videos.length}개</span></h3>
          <div class="flex flex-wrap gap-1.5" aria-label="운동 부위">
            <button type="button" data-video-part="all" aria-pressed="${part === 'all' || !part}" class="rounded-full px-3 py-2 text-[12px] font-bold ${part === 'all' || !part ? 'card-blue text-white' : 'bg-[#F4F6F9] text-[#475569]'}">전체 종목</button>
            ${labels.filter(label => byPart.has(label)).map(label => `<button type="button" data-video-part="${label}" aria-pressed="${part === label}" class="rounded-full px-3 py-2 text-[12px] font-bold ${part === label ? 'card-blue text-white' : 'bg-[#F4F6F9] text-[#475569]'}">${label} ${byPart.get(label)?.length || 0}</button>`).join('')}
            <button type="button" data-video-part="recent" aria-pressed="${part === 'recent'}" class="rounded-full px-3 py-2 text-[12px] font-bold ${part === 'recent' ? 'card-blue text-white' : 'bg-[#F4F6F9] text-[#475569]'}">최근 영상</button>
          </div>
          ${partVideos.length ? (part === 'recent' ? renderRows(partVideos, videoLimit) : renderGroups()) : '<p class="px-1 py-2 text-[12px] text-[#475569]">이 부위에 분류된 영상이 없어요.</p>'}
        </section>`;
    }

    function openExerciseRecord(name) {
      const key = String(name || '').trim().toLowerCase().replace(/\s+/g, '');
      const item = state.exerciseLibrary?.[key];
      if (!item) return;
      const guideLabel = item.videoId || item.videoUrl ? '자세 · 영상 보기' : '자세 보기';
      openModal(item.name, `
        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-2">
            <div class="rounded-xl bg-[#EFF6FF] p-3">
              <p class="text-[12px] font-bold text-[#475569]">최근 기록</p>
              <p class="mt-1 text-[15px] font-extrabold text-[#111827]">${item.lastWeight ? escapeHtml(item.lastWeight) + 'kg' : '중량 미입력'}${item.lastReps ? ' · ' + escapeHtml(item.lastReps) + '회' : ''}</p>
              ${item.lastDate ? `<p class="mt-1 text-[11px] text-[#475569]">${escapeHtml(item.lastDate)}</p>` : ''}
            </div>
            <div class="rounded-xl bg-[#F0FDFA] p-3">
              <p class="text-[12px] font-bold text-[#475569]">최고 무게</p>
              <p class="mt-1 text-[15px] font-extrabold text-[#111827]">${item.bestWeight ? escapeHtml(item.bestWeight) + 'kg' : '기록 없음'}</p>
            </div>
          </div>
          ${item.note ? `<p class="rounded-xl bg-[#F4F6F9] p-3 text-[13px] text-[#111827]">${escapeHtml(item.note)}</p>` : ''}
          <button type="button" id="exercise-record-guide" class="w-full rounded-xl bg-[#EFF6FF] py-3 text-[13px] font-bold text-[#1D4ED8]">${guideLabel}</button>
        </div>`);
      document.getElementById('exercise-record-guide')?.addEventListener('click', () =>
        openFormGuideModal(item.name, item.note, item.videoUrl, item.videoId));
    }

    // Install guidance is device-local and never stores credentials outside the existing member login.
    let fitInstallPrompt = null;
    let fitInstallPromptBusy = false;
    let fitInstallDismissed = false;
    let fitInstalledThisSession = false;
    let fitInstallSync = null;
    let fitInstallDeviceConfirmed = false;
    const fitInstallScope = () => JSON.stringify([state.memberName,state.token,fitInstallDevice().platform]);
    function fitInstallPreviouslyLaunched() {
      return fitInstallSync?.scope === fitInstallScope() && fitInstallSync.installed === true;
    }
    function fitInstallIsChecking() {
      return fitCanGuideInstall() && !!state.session && fitInstallDevice().platform !== 'desktop' &&
        (fitInstallSync?.scope !== fitInstallScope() || fitInstallSync.pending);
    }
    function refreshFitInstallEntry() {
      const slot = document.getElementById('fit-install-slot');
      const help = document.getElementById('fit-install-help-slot');
      if (slot) slot.innerHTML = renderFitInstallBanner();
      if (help) help.innerHTML = renderFitInstallHelp();
      bindFitInstallControls();
    }
    async function syncFitInstallStatus(force = false) {
      const device = fitInstallDevice();
      if (!fitCanGuideInstall() || !state.session || device.platform === 'desktop') return;
      const scope = fitInstallScope();
      if (!force && fitInstallSync?.scope === scope) return;
      const current = {scope,pending:true,installed:fitInstallPreviouslyLaunched()};
      fitInstallSync = current;
      const active = () => fitInstallSync === current && fitInstallScope() === scope;
      const payload = {action:'appInstallStatus',member:state.memberName,date:state.selectedDate,
        session:state.session,platform:device.platform};
      let detected = fitIsInstalled();
      try {
        if (!detected && device.platform === 'android' && !device.webview && typeof navigator.getInstalledRelatedApps === 'function') {
          // Some mobile browsers never settle this optional API. Do not block
          // either member status sync or the visible installation shortcut.
          let timer;
          let apps;
          try {
            apps = await Promise.race([
              navigator.getInstalledRelatedApps(),
              new Promise(resolve => { timer = setTimeout(() => resolve([]), 1500); })
            ]);
          } finally { clearTimeout(timer); }
          detected = apps.some(a => a.platform === 'webapp' &&
            (a.id === location.origin + '/' || a.id === '/' ||
             a.url === location.origin + '/manifest.webmanifest' || a.url === '/manifest.webmanifest'));
          if (detected && active()) {
            fitInstallDeviceConfirmed = true;
            refreshFitInstallEntry();
          }
        }
      } catch {}
      if (!active()) return;
      try {
        const result = await postRecords({...payload,...(detected?{installed:true}:{})});
        if (active()) current.installed = result?.installed === true;
      } catch {} finally {
        if (active()) {
          current.pending = false;
          refreshFitInstallEntry();
        }
      }
    }
    // Refresh when returning from a launched home-screen app or another browser tab.
    window.addEventListener('focus', () => {
      if (!fitInstallSync?.pending) void syncFitInstallStatus(true);
    });
    const FIT_INSTALL_DISMISS = 'fit_install_guide_dismissed_v1';
    window.addEventListener('beforeinstallprompt', event => {
      if (fitInstallDevice().platform !== 'android' || fitInstallDevice().webview) return;
      event.preventDefault();
      fitInstallPrompt = event;
    });
    window.addEventListener('appinstalled', () => {
      fitInstallPrompt = null;
      fitInstalledThisSession = true;
      try { sessionStorage.setItem('fit_install_completed_in_tab_v1', '1'); } catch {}
      dismissFitInstallGuide();
      refreshFitInstallEntry();
      void syncFitInstallStatus(true);
      document.getElementById('fit-install-native')?.remove();
      document.getElementById('fit-install-status')?.replaceChildren('홈 화면에서 FIT-CONNECT 아이콘을 확인해 주세요.');
    });
    function fitInstallDevice(ua = navigator.userAgent, platform = navigator.platform, touch = navigator.maxTouchPoints) {
      const ios = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && touch > 1);
      const android = /Android/i.test(ua);
      const webview = /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|\bwv\b/i.test(ua);
      return { platform: ios ? 'ios' : android ? 'android' : 'desktop', webview };
    }
    function fitIsInstalled() {
      // Installed app launches can be detected reliably. A native installation event
      // also hides this tab's entry immediately (and across reloads of this tab).
      if (fitInstalledThisSession || navigator.standalone === true ||
          window.matchMedia?.('(display-mode: standalone)').matches === true) return true;
      try { return sessionStorage.getItem('fit_install_completed_in_tab_v1') === '1'; } catch { return false; }
    }
    function fitShowInstallBanner() {
      if (fitIsInstalled() || fitInstallDevice().platform === 'desktop' || fitInstallDismissed) return false;
      try { return localStorage.getItem(FIT_INSTALL_DISMISS) !== '1'; } catch { return true; }
    }
    function dismissFitInstallGuide() {
      fitInstallDismissed = true;
      try { localStorage.setItem(FIT_INSTALL_DISMISS, '1'); } catch {}
      const banner = document.getElementById('fit-install-banner');
      if (banner) {
        banner.outerHTML = renderFitInstallBanner();
        bindFitInstallControls();
      }
    }
    function fitCanViewInstallGuide() {
      // Instructions are public. Keep the shortcut available in desktop-site mode
      // or when the selected day's record is not verified.
      return state.appMode === 'member' && state.isLive && !!state.token && !state.loading && !state.dayReadError;
    }
    function fitCanGuideInstall() {
      // Copying a private member link still requires a verified member record.
      return fitCanViewInstallGuide() && state.mealReadVerified;
    }
    function renderFitInstallBanner() {
      if (!fitCanViewInstallGuide() || fitIsInstalled() || fitInstallDeviceConfirmed || fitInstallPreviouslyLaunched()) return '';
      const expanded = !fitInstallIsChecking() && fitShowInstallBanner();
      return `<section id="fit-install-banner" class="fit-install-entry fit-install-surface">
        <img src="/apple-touch-icon.png?v=20261123" alt="" width="40" height="40"/>
        <button type="button" id="fit-install-reopen" class="fit-install-entry-link">
          <strong>${expanded ? '홈 화면에 앱처럼 추가하기' : '앱 설치 방법'}</strong>
          <span>아이폰 · 아이패드 · 갤럭시 모두 가능</span>
        </button>
        <button type="button" id="fit-install-open" class="fit-install-entry-action" aria-label="앱 바로 설치하기">앱 바로 설치하기 ›</button>
        ${expanded ? '<button type="button" id="fit-install-dismiss" aria-label="설치 안내 간단히 보기" class="fit-install-entry-dismiss">나중에</button>' : ''}
      </section>`;
    }
    function renderFitInstallHelp() {
      if (!fitCanViewInstallGuide() || fitIsInstalled() || !(fitInstallDeviceConfirmed || fitInstallPreviouslyLaunched())) return '';
      return '<button type="button" id="fit-install-help" class="w-full min-h-[44px] text-[12px] font-semibold text-[#64748B] text-center">앱 설치 방법 · 다른 기기에서 설치하기 ›</button>';
    }
    function bindFitInstallControls() {
      const help = document.getElementById('fit-install-help');
      if (help) help.onclick = () => openFitInstallGuide();
      const open = document.getElementById('fit-install-open');
      const reopen = document.getElementById('fit-install-reopen');
      const dismiss = document.getElementById('fit-install-dismiss');
      if (open) open.onclick = () => requestFitInstall();
      if (reopen) reopen.onclick = () => requestFitInstall();
      if (dismiss) dismiss.onclick = dismissFitInstallGuide;
    }
    async function requestFitInstall() {
      if (!fitCanViewInstallGuide() || fitIsInstalled() || fitInstallPromptBusy) return;
      const device = fitInstallDevice();
      const prompt = device.platform === 'android' && !device.webview ? fitInstallPrompt : null;
      if (!prompt) { openFitInstallGuide(); return; }
      // Must call prompt directly in this user click, before any asynchronous work.
      // A captured browser prompt can be used only once.
      fitInstallPrompt = null;
      fitInstallPromptBusy = true;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice?.outcome === 'accepted' || fitIsInstalled()) {
          // The appinstalled event, not the user's choice alone, confirms installation.
          if (typeof showToast === 'function') showToast('홈 화면의 FIT-CONNECT 아이콘을 확인해 주세요.');
          return;
        }
        openFitInstallGuide('android');
      } catch {
        if (!fitIsInstalled()) openFitInstallGuide('android');
      } finally {
        fitInstallPromptBusy = false;
      }
    }
    function fitInstallSteps(platform, webview) {
      const ios = platform === 'ios';
      return [
        ...(webview ? [['↗','Safari 또는 Chrome에서 열기', '카카오톡 등에서 오른쪽 위 또는 아래의 ⋯ 메뉴를 눌러 외부 브라우저로 열어 주세요. 메뉴가 없으면 아래 링크 복사 버튼을 이용하세요.']] : []),
        [ios ? '↑' : '⋮', ios ? 'Safari에서 공유 버튼 누르기' : 'Chrome에서 오른쪽 위 ⋮ 누르기', ios ? '네모 위 화살표 버튼 또는 페이지 메뉴 → 공유를 눌러 주세요.' : 'Chrome에서 ⋮ 메뉴를 눌러 주세요.'],
        ['＋','홈 화면에 추가',ios ? '공유 목록을 아래로 내려 “홈 화면에 추가”를 선택하세요.' : '“홈 화면에 추가” 또는 “설치 및 바로가기 만들기”를 선택하세요.'],
        ['✓',ios ? '추가 누르기' : '설치 또는 추가 누르기',ios ? '“웹 앱으로 열기”가 보이면 켜고 추가를 누르세요. 홈 화면의 FIT-CONNECT 아이콘을 열면 돼요.' : 'FIT-CONNECT 설치를 확인하고 홈 화면의 아이콘을 열면 돼요.']
      ];
    }
    function openFitInstallGuide(selected) {
      if (!fitCanViewInstallGuide() || fitIsInstalled()) return;
      const device = fitInstallDevice();
      const platform = selected || (device.platform === 'android' ? 'android' : 'ios');
      const steps = fitInstallSteps(platform, device.webview);
      openModal('앱처럼 사용하기', `<div class="space-y-3 fit-install-guide">
        <div class="flex items-center gap-3 rounded-2xl p-3 fit-install-surface">
          <img src="/apple-touch-icon.png?v=20261123" alt="FIT-CONNECT 아이콘" width="52" height="52" class="rounded-2xl"/>
          <div><p class="font-extrabold text-[#302C26] text-[16px]">FIT-CONNECT</p><p class="text-[12px] text-[#625C52]">아이폰·아이패드와 갤럭시 모두 이용할 수 있어요.</p></div>
        </div>
        <p class="fit-install-device-label">사용하는 휴대폰을 선택해 주세요</p>
        <div class="fit-install-platforms" role="group" aria-label="휴대폰 종류">
          <button type="button" data-fit-install-platform="ios" aria-pressed="${platform==='ios'}" class="fit-install-platform"><strong>아이폰 · 아이패드</strong><span>Safari 설치 방법</span></button>
          <button type="button" data-fit-install-platform="android" aria-pressed="${platform==='android'}" class="fit-install-platform"><strong>갤럭시 · 안드로이드</strong><span>Chrome 설치 방법</span></button>
        </div>
        ${platform==='android' && device.platform==='android' && fitInstallPrompt && !device.webview ? '<button id="fit-install-native" type="button" class="fit-install-primary">바로 앱 설치하기</button>' : ''}
        <ol class="space-y-2">${steps.map(([icon,title,desc],i)=>`<li class="flex gap-3 rounded-2xl border border-[#E5DED1] p-3">
          <div aria-hidden="true" class="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center bg-[#F3F1EC] text-[#49463D] text-[23px] font-bold">${icon}</div>
          <div class="min-w-0"><p class="text-[14px] font-extrabold text-[#302C26]">${i+1}. ${title}</p><p class="text-[13px] text-[#625C52] leading-relaxed mt-1">${desc}</p></div></li>`).join('')}</ol>
        <div class="rounded-xl bg-[#F7F4EE] p-3 text-[12px] text-[#625C52] space-y-2"><p>설치 후 “회원 연결이 필요해요”가 나오면 기존에 받은 회원 전용 링크를 복사해 앱의 연결 화면에 붙여넣으세요. 회원 링크는 다른 사람과 공유하지 마세요.</p>
          ${fitCanGuideInstall()?'<button type="button" id="fit-install-copy" class="w-full min-h-[44px] rounded-xl border border-[#CFC7BA] bg-white font-bold text-[#49463D]">내 회원 전용 링크 복사</button>':''}</div>
        <p id="fit-install-status" role="status" class="text-[13px] text-[#49463D]"></p>
        <button type="button" id="fit-install-done" class="fit-install-primary">확인했어요</button>
      </div>`);
      document.querySelectorAll('[data-fit-install-platform]').forEach(b => b.addEventListener('click', () => openFitInstallGuide(b.dataset.fitInstallPlatform)));
      const status = document.getElementById('fit-install-status');
      document.getElementById('fit-install-copy')?.addEventListener('click', async () => {
        if (!fitCanGuideInstall()) return;
        const ok = await copyTextSafe(memberLinkUrl(location.origin + '/', state.memberName, state.token));
        if (status.isConnected) status.textContent = ok ? '복사했어요. Safari 또는 Chrome 주소창, 또는 앱의 연결 화면에 붙여넣으세요.' : '복사하지 못했어요. 코치가 보내준 기존 전용 링크를 복사해 주세요.';
      });
      document.getElementById('fit-install-native')?.addEventListener('click', () => requestFitInstall());
      document.getElementById('fit-install-done')?.addEventListener('click', () => { dismissFitInstallGuide(); closeModal(); });
    }
    function parseFitInstallMemberLink(raw, origin) {
      try {
        const url = new URL(String(raw || '').trim());
        if (url.origin !== origin || url.username || url.password || !['/','/index','/index.html','/v2','/v2.html'].includes(url.pathname)) return null;
        const fragment = new URLSearchParams(url.hash.slice(1));
        const params = fragment.has('token') ? fragment : url.searchParams;
        const name = (params.get('name') || params.get('member') || '').trim();
        const token = (params.get('token') || '').trim();
        return name && name.length <= 100 && token && token.length <= 200 ? {name,token} : null;
      } catch { return null; }
    }
    function bindFitInstallRecovery() {
      const form = document.getElementById('fit-install-recovery-form');
      form?.addEventListener('submit', event => {
        event.preventDefault();
        const input = document.getElementById('fit-install-link-input');
        const parsed = parseFitInstallMemberLink(input.value, location.origin);
        if (!parsed) { document.getElementById('fit-install-recovery-status').textContent='FIT-CONNECT 회원 전용 링크 전체를 붙여넣어 주세요.'; return; }
        input.value = '';
        // The normal credential bootstrap removes the fragment and the server verifies the token.
        location.replace(memberLinkUrl(location.origin + '/', parsed.name, parsed.token));
      });
    }

    // Journal and feedback notifications are enabled by default once the member grants the browser permission.
    // Browsers require that first permission decision to be made by the member; no app can bypass it.
    let fitPushContext=null;
    function bindFitPushControls(){
      const slot=document.getElementById('fit-push-slot');
      if(!slot||!fitCanGuideInstall()||!state.session||!('serviceWorker' in navigator)||
        !('PushManager' in window)||!('Notification' in window))return;
      const member=state.memberName,date=state.selectedDate,session=state.session;
      const current=()=>state.appMode==='member'&&state.memberName===member&&state.session===session&&
        document.getElementById('fit-push-slot')===slot;
      if(!fitPushContext||fitPushContext.member!==member||fitPushContext.session!==session){
        fitPushContext={member,session,config:postRecords({action:'pushConfig',member,date,session}).catch(()=>null)};
      }
      const context=fitPushContext;
      void context.config.then(async config=>{
        if(!current()||!config?.available)return;
        const registration=await navigator.serviceWorker.getRegistration();
        if(!current()||!registration?.active||!registration.pushManager)return;
        const localKey='fit_push_opt_in_v1_'+encodeURIComponent(member);
        const showStatus=message=>{
          const notice=document.createElement('p');
          notice.className='w-full min-h-[44px] px-3 py-2 text-[12px] font-semibold text-[#64748B] text-center';
          notice.setAttribute('role','status');notice.textContent=message;slot.replaceChildren(notice);
        };
        const subscribe=async()=>{
          const raw=atob(config.publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-config.publicKey.length%4)%4));
          const applicationServerKey=Uint8Array.from(raw,c=>c.charCodeAt(0));
          const sub=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
          if(!current())return false;
          const result=await postRecords({action:'pushSubscribe',member,date,session,subscription:sub.toJSON()});
          if(result?.subscribed!==true)throw Error('알림 등록을 확인하지 못했어요');
          try{localStorage.setItem(localKey,'1');}catch{}
          return true;
        };
        const prompt=()=>{
          if(!current())return;
          const button=document.createElement('button');
          button.type='button';button.className='w-full min-h-[48px] rounded-xl bg-[#302C26] px-4 text-[13px] font-extrabold text-white shadow-sm';
          button.textContent='PT 일지 · 피드백 알림 켜기';
          slot.replaceChildren(button);
          button.onclick=async()=>{
            if(!current())return;
            button.disabled=true;
            try{
              if(await Notification.requestPermission()!=='granted'){
                showStatus('알림이 꺼져 있어요. 브라우저 설정에서 FIT-CONNECT 알림을 허용해 주세요.');
                return;
              }
              if(await subscribe())showStatus('PT 일지 · 피드백 알림이 켜져 있어요.');
            }catch{showStatus('알림을 설정하지 못했어요. 연결과 브라우저 권한을 확인해 주세요.');}
            finally{button.disabled=false;}
          };
        };
        if(Notification.permission==='granted'){
          try{
            if(await subscribe())showStatus('PT 일지 · 피드백 알림이 켜져 있어요.');
          }catch{prompt();}
        }else if(Notification.permission==='denied'){
          showStatus('알림이 꺼져 있어요. 브라우저 설정에서 FIT-CONNECT 알림을 허용해 주세요.');
        }else{
          prompt();
        }
      }).catch(()=>{});
    }

    function renderMemberView() {
      if (state.loading) {
        return `<div class="fit-loading" role="status"><span class="fit-sr-only">운동 기록을 불러오는 중이에요</span><div class="fit-loading-hero" aria-hidden="true"><div class="skeleton fit-skel-line fit-skel-short"></div><div class="skeleton fit-skel-line fit-skel-heading"></div><div class="skeleton fit-skel-line fit-skel-medium"></div><div class="skeleton fit-skel-body"></div><div class="fit-skel-actions"><div class="skeleton"></div><div class="skeleton"></div></div></div><div class="fit-loading-row" aria-hidden="true"><div class="skeleton fit-skel-icon"></div><div class="fit-skel-copy"><div class="skeleton fit-skel-line fit-skel-medium"></div><div class="skeleton fit-skel-line fit-skel-short"></div></div></div><div class="fit-loading-row" aria-hidden="true"><div class="skeleton fit-skel-icon"></div><div class="fit-skel-copy"><div class="skeleton fit-skel-line fit-skel-medium"></div><div class="skeleton fit-skel-line fit-skel-short"></div></div></div></div>`;
      }

      const wr = getWorkoutRate();
      const ds = getDietStats();
      const score = computeCareScore();
      const chk = state.record.dailyCheckin || {};
      const workoutPoint = getDailyWorkoutPoint(state.selectedDate, state.record, state.insights);
      const coachNote = getMemberManualCoachNote();
      const pr = state.insights?.weekly?.improvements?.[0];
      if (state.memberTab === 'report') {
        const routines = state.record.routines || [];
        const showWorkoutPoint = Boolean(workoutPoint.homeNote && (!coachNote || ['manual','history','exercise'].includes(workoutPoint.kind)) && workoutPoint.homeNote !== coachNote);
        const ptCount = routines.filter(r => r.routineType !== 'homework').length;
        const recentPt = state.insights?.latestPt;
        const diaryDate = ptCount ? state.selectedDate : (recentPt?.date || '');
        const diaryCount = ptCount || recentPt?.count || 0;
        const ptDiaryTitle = diaryDate === getTodayKST()
          ? '오늘 PT 수업 일지'
          : diaryDate ? `${formatPtDate(diaryDate)} PT 수업 일지` : 'PT 수업 일지';
        const homework = routines.filter(r => r.routineType === 'homework');
        const homeworkDone = r => {
          const count = Math.max(1, Number(r.sets) || r.completedSets?.length || 3);
          return Array.isArray(r.completedSets) && r.completedSets.length >= count && r.completedSets.slice(0, count).every(Boolean);
        };
        const completedHomework = homework.filter(homeworkDone).length;
        const pendingRoutine = homework.find(r => !homeworkDone(r));
        const isPtDay = Boolean(state.record.ptScheduled);
        const ptTime = isPtDay ? state.record.ptTime : '';
        const personalWorkoutDone = homework.length > 0 && !pendingRoutine;
        const prioritizeHomework = homework.length > 0 && !ptCount && !isPtDay;
        const showMission = homework.length > 0;
        const showUpcomingPt = isPtDay && !ptCount;
        const nextPt = state.insights?.scheduleAsOf === state.selectedDate && state.insights?.nextPt?.date > state.selectedDate ? state.insights.nextPt : null;
        const missionLabel = `오늘의 개인 운동 숙제 (${completedHomework}/${homework.length})`;
        const missionTitle = pendingRoutine
          ? pendingRoutine.name
          : (personalWorkoutDone ? '오늘 배정된 개인 운동 완료!' : `🗓 PT 수업 예정${ptTime ? ` (${ptTime})` : ''}`);
        const lessonIcon = '<svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 004 0a2 2 0 00-4 0"/></svg>';

        const showFullPtDiary = ptCount > 0 && state.selectedDate === getTodayKST();
        const ptDiaryCard = `<button type="button" id="home-pt-diary" data-diary-date="${escapeHtml(diaryDate)}" class="card-teal tap-scale w-full p-4 rounded-[22px] text-white text-left flex items-center gap-3 shadow-sm">
                <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-white/20">${lessonIcon}</span>
                <span class="flex-1 min-w-0">
                  <span class="block text-[15px] font-extrabold">${ptDiaryTitle}</span>
                  <span class="block text-[12px] font-semibold mt-1">${ptCount && ptTime ? `${escapeHtml(ptTime)} · ` : ''}${diaryCount ? `${diaryCount}종목 · 수업 내용 보기` : '최근 수업 기록 확인하기'}</span>
                </span>
                <span class="shrink-0 text-lg font-bold" aria-hidden="true">›</span>
              </button>`;
        const compactPtDiary = `<button type="button" id="home-pt-diary" data-diary-date="${escapeHtml(diaryDate)}" class="tap-scale w-full rounded-2xl px-3.5 py-3 text-left flex items-center gap-3 text-white" style="background:#0D756C;border:1px solid #095F57">
                <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background:rgba(255,255,255,.16);color:white">${lessonIcon}</span>
                <span class="flex-1 min-w-0">
                  <span class="block text-[14px] font-extrabold text-white">최근 PT 일지</span>
                  <span class="block text-[12px] font-semibold text-white/90 mt-0.5">${diaryDate ? escapeHtml(formatPtDate(diaryDate)) : '지난 수업 기록'}${diaryCount ? ' · ' + diaryCount + '개 종목' : ''}</span>
                </span>
                <span class="shrink-0 text-[11px] font-bold rounded-lg px-2 py-1.5" style="background:rgba(255,255,255,.16);color:white">다시 보기 <span aria-hidden="true">›</span></span>
              </button>`;
        const ptScheduleCard = `<button type="button" id="home-pt-schedule" class="tap-scale w-full p-4 rounded-[22px] bg-white text-left flex items-center gap-3 border border-[#DBEAFE] shadow-sm">
                <span class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[#1D4ED8] text-white">${lessonIcon}</span>
                <span class="flex-1 min-w-0">
                  <span class="block text-[12px] font-extrabold text-[#0F766E]">오늘의 PT 일정</span>
                  <span class="block text-[18px] font-extrabold text-[#111827] mt-1">${ptTime ? escapeHtml(ptTime) + ' · PT 수업 예정' : 'PT 수업 예정'}</span>
                  <span class="block text-[12px] font-semibold text-[#1D4ED8] mt-1">수업일지 보기 ›</span>
                </span>
              </button>`;
        const missionCard = `
              <div class="p-4 rounded-[22px] transition flex items-center justify-between gap-2 shadow-[0_4px_20px_rgba(15,23,42,0.04)] ${personalWorkoutDone ? 'card-teal text-white' : 'bg-white text-[#111827]'}">
                <button type="button" id="btn-home-mission" class="tap-scale flex items-center gap-3 text-left flex-1 min-w-0">
                  <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white" style="background:${personalWorkoutDone ? 'rgba(255,255,255,.2)' : '#142E50'}">
                    ${lessonIcon}
                  </div>
                  <div class="min-w-0">
                    <span class="text-[10px] font-extrabold ${personalWorkoutDone ? 'text-white/80' : 'text-[#0F766E]'}">${missionLabel}</span>
                    <p class="text-[15px] font-extrabold">개인운동 일지</p>
                    <p class="text-[11px] font-semibold truncate">${escapeHtml(missionTitle)}</p>
                    <p class="text-[12px] font-semibold ${personalWorkoutDone ? 'text-white/90' : 'text-[#1D4ED8]'}">${pendingRoutine ? '개인 운동일지에서 체크하기 ›' : (homework.length ? '개인 운동일지 보기 ›' : '수업일지 보기 ›')}</p>
                  </div>
                </button>
                ${pendingRoutine ? `<button type="button" id="btn-home-guide" data-gtitle="${escapeHtml(missionTitle)}" data-gnote="${escapeHtml(pendingRoutine.note || '')}" class="tap-scale shrink-0 px-3 py-1.5 rounded-full text-[11px] font-extrabold bg-[#EFF6FF] text-[#1D4ED8]">자세 팁 ▶</button>` : ''}
              </div>
            `;

        return `
          <div class="space-y-3.5 fit-home">
            ${showUpcomingPt ? ptScheduleCard : ''}
            <div id="fit-install-slot" class="empty:hidden">${renderFitInstallBanner()}</div>
            <div id="fit-install-help-slot" class="empty:hidden">${renderFitInstallHelp()}</div>
            <div id="fit-push-slot" class="empty:hidden"></div>
            ${prioritizeHomework ? missionCard : (showFullPtDiary ? ptDiaryCard : '')}
            ${!showUpcomingPt && nextPt ? `<div class="bg-white rounded-[22px] p-3.5 flex items-center justify-between gap-2 shadow-sm"><span class="text-[12px] font-bold text-[#475569]">다음 PT 수업</span><span class="text-[14px] font-extrabold text-[#111827]">${escapeHtml(formatPtDate(nextPt.date))}${nextPt.time ? ' · '+escapeHtml(nextPt.time) : ''}</span></div>` : ''}
            ${hasUnreadFeedback() ? `<button type="button" id="home-unread-feedback" class="tap-scale w-full rounded-[22px] p-3.5 bg-[#EFF6FF] border border-[#DBEAFE] text-left flex items-center justify-between gap-2"><span class="text-[14px] font-extrabold text-[#1D4ED8]">새 코치 피드백이 있어요</span><span class="text-[12px] font-bold text-[#1D4ED8]">확인하기 ›</span></button>` : ''}

            <!-- Hero Card -->
            <section class="fit-home-hero hero-navy rounded-[26px] p-5 text-white shadow-[0_14px_30px_rgba(30,58,138,0.28)]">
              <div class="flex items-center justify-between gap-3">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-white">${state.selectedDate}</span>
                    ${pr ? `<button type="button" id="btn-open-pr" class="tap-scale text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#5EEAD4]/20 text-[#5EEAD4]">🏆 ${escapeHtml(pr.name)} +${pr.current - pr.previous}kg ›</button>` : ''}
                  </div>
                  <h1 class="text-[22px] font-extrabold tracking-tight leading-snug mt-2">${escapeHtml(state.memberName)}님의<br/>오늘 운동노트</h1>
                  <p class="text-[11px] font-semibold text-white/80 mt-1">${workoutPoint.day} · 명진 트레이너의 1:1 PT 케어</p>
                  <div class="flex flex-wrap gap-x-3 gap-y-1 mt-2.5 text-[11px] font-bold">
                    <span class="flex items-center gap-1 text-[#60A5FA]"><span class="w-2 h-2 rounded-full bg-[#60A5FA]"></span>관리 ${score}</span>
                    <span class="flex items-center gap-1 text-[#5EEAD4]"><span class="w-2 h-2 rounded-full bg-[#5EEAD4]"></span>식단 ${ds.pct}%</span>
                    <span class="flex items-center gap-1 text-white"><span class="w-2 h-2 rounded-full bg-white"></span>루틴 ${wr.pct}%</span>
                  </div>
                </div>

              </div>

              <div class="fit-home-coach-note mt-4 p-3.5 rounded-2xl bg-white/10 border border-white/15 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] font-bold text-white/90">FROM 명진 트레이너</span>
                  <button type="button" id="go-lesson" class="text-[11px] font-bold text-[#60A5FA]">운동일지 ›</button>
                </div>
                ${coachNote || !showWorkoutPoint ? `<p class="text-[13px] text-white/95 leading-relaxed">${escapeHtml(coachNote || '수업일지에서 운동 기록을 확인해 보세요.')}</p>` : ''}
                ${showWorkoutPoint ? `
                  <div class="${coachNote ? 'pt-2 border-t border-white/15' : ''}">
                    <p class="text-[10px] font-bold text-[#5EEAD4] mb-1">${workoutPoint.day} ${workoutPoint.homeTopic}</p>
                    <p class="${coachNote ? 'text-[12px] text-white/80' : 'text-[13px] text-white/95'} leading-relaxed">${escapeHtml(workoutPoint.homeNote)}</p>
                  </div>` : ''}
                <div class="flex items-center gap-2 pt-0.5">
                  <button type="button" data-rval="확인했어요 👍" class="fb-react-btn tap-scale px-3 py-1 rounded-full text-[11px] font-bold transition ${state.feedbackReaction === '확인했어요 👍' ? 'bg-[#5EEAD4] text-[#0F172A]' : 'bg-white/15 text-white/90'}">확인했어요 👍</button>
                  <button type="button" data-rval="불태웠어요 🔥" class="fb-react-btn tap-scale px-3 py-1 rounded-full text-[11px] font-bold transition ${state.feedbackReaction === '불태웠어요 🔥' ? 'bg-[#5EEAD4] text-[#0F172A]' : 'bg-white/15 text-white/90'}">불태웠어요 🔥</button>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2 mt-3.5">
                <button type="button" id="btn-verify" class="col-span-2 tap-scale py-3.5 rounded-2xl text-[14px] font-extrabold transition flex items-center justify-center gap-1.5 shadow-md ${chk.workout === 'done' ? 'bg-[#5EEAD4] text-[#0F172A]' : 'bg-white text-[#1E3A8A]'}">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
                  <span>${chk.workout === 'done' ? '오늘 운동 인증 완료!' : '오늘 운동 인증하기'}</span>
                </button>
                <button type="button" id="btn-open-ounwan" class="tap-scale py-3.5 rounded-2xl bg-white/15 text-white text-[12px] font-extrabold flex items-center justify-center">오운완 카드</button>
              </div>
            </section>

            ${!showFullPtDiary ? compactPtDiary : ''}
            ${state.isLive&&!state.dayReadError&&!state.loading?`<section id="home-weight-quick" class="rounded-[24px] border border-[#D8E3F2] shadow-sm">
              <div class="flex items-center gap-2">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap"><h2 class="text-[15px] font-extrabold text-[#192D48]">오늘의 체중</h2><span data-weight-badge role="status" class="hidden text-[11px] font-semibold text-[#526987]"></span></div>
                  <p class="weight-measure-guide">아침 공복, 같은 체중계에서 측정해 주세요.</p>
                </div>
                <button type="button" data-weight-history class="shrink-0 text-[12px] font-semibold text-[#64748B] min-h-[44px]">기록 내역 ›</button>
              </div>
              <div data-weight-content class="min-h-[48px]"><p class="text-[12px] text-[#64748B]">불러오는 중…</p></div>
              <p data-weight-status role="status" class="text-[11px] text-[#64748B] min-w-0"></p>
            </section>`:''}



            ${!prioritizeHomework && showMission ? missionCard : ''}

            <!-- Magazine always visible on member home -->
            <!-- High-Visibility FIT-CONNECT MAGAZINE -->
            <section class="rounded-[24px] p-5 bg-white shadow-[0_6px_24px_rgba(30,58,138,0.08)] border border-[#DBEAFE] space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <h2 class="text-[18px] font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap">알쓸 운동상식 <span class="text-[#2563EB]">✦</span></h2>
                  <p class="text-[12px] text-[#64748B] mt-1">운동 · 식단 · 회복, 오늘의 세 가지 이야기</p>
                </div>
                <span class="shrink-0 px-2.5 py-1.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-bold whitespace-nowrap">매일 3편</span>
              </div>
              <div id="home-magazine-list" class="space-y-2">${renderHomeMagazine()}</div>
            </section>






          </div>
        `;
      }

      if (state.memberTab === 'lesson') {
        const rs = state.record.routines || [];
        const hasPersonalWorkout = rs.some(r => r.routineType === 'homework');
        const hasPtRecord = rs.some(r => r.routineType !== 'homework');
        const lessonRows=rs.map((r,i)=>({r,i})).filter(({r})=>state.lessonView==='pt'?r.routineType!=='homework':state.lessonView==='personal'?r.routineType==='homework':true);
        const lessonDone=lessonRows.filter(({r})=>isRoutineDone(r)).length;
        const normKey = n => String(n || '').trim().toLowerCase().replace(/\s+/g, '');
        const libItems = Object.values(state.exerciseLibrary || {})
          .filter(it => normKey(it.name).includes(normKey(state.lessonSearch)))
          .sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''));
        return `
          <div class="space-y-3.5">
            <div class="hero-navy rounded-[24px] p-5 text-white">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-[12px] font-bold text-[#60A5FA]">${state.selectedDate} 운동일지</span>
                <div class="flex gap-1.5">
                  <button type="button" id="btn-open-timer-lesson" class="tap-scale px-2.5 py-1 rounded-full bg-white/15 text-[#5EEAD4] text-[11px] font-extrabold"><span id="rest-timer-badge">${state.timer.remaining > 0 ? '⏱ ' + formatMMSS(state.timer.remaining) : '⏱ 타이머 설정'}</span></button>
                  <button type="button" id="btn-open-plate-lesson" class="tap-scale px-2.5 py-1 rounded-full bg-white/10 text-white text-[11px] font-bold">🏋️ 원판 계산</button>
                </div>
              </div>
              <p class="text-[13px] text-white/90 mt-2.5 leading-relaxed">${escapeHtml(coachNote || workoutPoint.note)}</p>
            </div>

            ${state.record.ptScheduled ? `
              <div class="p-4 rounded-[22px] bg-[#F0FDFA] border border-[#99F6E4] flex items-start gap-3">
                <div class="w-9 h-9 rounded-2xl card-teal text-white flex items-center justify-center text-base shrink-0">🗓</div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[14px] font-extrabold text-[#0F766E]">PT 수업 일정</span>
                    ${state.record.ptTime ? `<span class="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white text-[#0F766E] shadow-sm">${escapeHtml(state.record.ptTime)} 수업</span>` : ''}
                  </div>
                  <p class="text-[12px] text-[#115E59] mt-0.5 leading-snug">
                    ${hasPtRecord ? '이 날짜의 PT 수업 일지가 등록됐어요.' : '이 날짜의 PT 수업 일지는 아직 등록되지 않았어요.'}
                  </p>
                </div>
              </div>
            ` : ''}

            <section class="rounded-[22px] bg-white p-4 space-y-2">
              <h3 class="text-[15px] font-extrabold text-[#111827]">유산소 운동 기록</h3>
              <p class="text-[12px] text-[#475569]">오늘 실제로 운동한 총 시간을 입력해 주세요.</p>
              <form id="cardio-form" class="flex items-center gap-2">
                <input id="cardio-minutes" aria-label="유산소 운동 시간(분)" type="number" min="0" max="1440" step="1" required inputmode="numeric" placeholder="분" value="${Number.isInteger(chk.cardioMinutes) ? chk.cardioMinutes : ''}" class="min-w-0 flex-1 rounded-xl bg-[#F4F6F9] p-3 text-[16px] font-bold" />
                <span class="text-[13px] font-bold">분</span>
                <button type="submit" class="hero-navy rounded-xl px-4 py-3 text-[13px] font-bold text-white">저장</button>
              </form>
              <p id="cardio-status" role="status" class="text-[12px] text-[#475569]">${Number.isInteger(chk.cardioMinutes) ? '저장된 기록: '+chk.cardioMinutes+'분' : '아직 기록하지 않았어요.'}</p>
            </section>

            <section class="rounded-[22px] bg-white p-4 flex items-center justify-between gap-3">
              <div><h3 class="text-[14px] font-bold">해당 날짜 체중</h3><p id="lesson-weight-value" class="text-[15px] font-extrabold mt-1" role="status">불러오는 중…</p></div>
              <button type="button" id="lesson-weight-open" class="rounded-xl hero-navy px-3 py-2.5 text-white font-bold text-[12px]">체중 기록 ›</button>
            </section>
            <!-- Exercise diary: PT lessons, personal routines and exercise archive -->
            <div class="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white shadow-sm">
              <button type="button" data-lview="pt" class="lview-btn tap-scale py-2.5 rounded-xl text-[12px] font-extrabold transition ${state.lessonView === 'pt' ? 'hero-navy text-white shadow-sm' : 'text-[#6B7280]'}">PT 수업 (${rs.filter(r=>r.routineType!=='homework').length})</button>
              <button type="button" data-lview="personal" class="lview-btn tap-scale py-2.5 rounded-xl text-[12px] font-extrabold transition ${state.lessonView === 'personal' ? 'hero-navy text-white shadow-sm' : 'text-[#6B7280]'}">개인운동 (${rs.filter(r=>r.routineType==='homework').length})</button>
              <button type="button" data-lview="library" class="lview-btn tap-scale py-2.5 rounded-xl text-[12px] font-extrabold transition ${state.lessonView === 'library' ? 'hero-navy text-white shadow-sm' : 'text-[#6B7280]'}">내 종목 (${Object.keys(state.exerciseLibrary || {}).length})</button>
            </div>

            ${state.lessonView === 'library' ? `
              <div class="bg-white rounded-[24px] p-5 space-y-3">
                <div>
                  <h3 class="text-[15px] font-extrabold text-[#111827]">종목별 기록</h3>
                </div>
                <input id="lesson-lib-search" value="${escapeHtml(state.lessonSearch)}" placeholder="종목 이름으로 바로 찾기 (예: 스쿼트, 랫풀다운)..." class="w-full text-[13px] px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9] focus:outline-none" />
                <div class="divide-y divide-[#E2E8F0]">
                  ${libItems.length ? libItems.slice(0, state.lessonLibraryLimit).map(it => `
                    <div class="flex items-center gap-2">
                      <button type="button" data-exercise-record="${escapeHtml(it.name)}" class="flex min-w-0 flex-1 items-center justify-between gap-3 py-3 text-left text-[13px] font-bold text-[#111827]">
                        <span class="min-w-0 break-words">${escapeHtml(it.name)}</span>
                        <span aria-hidden="true" class="shrink-0 text-[#1D4ED8]">›</span>
                      </button>
                      ${state.trainerPassword ? `<button type="button" data-libdel="${escapeHtml(it.name)}" data-libvidid="${escapeHtml(it.videoId || '')}" data-libdate="${escapeHtml(it.lastDate || '')}" class="lib-del-btn shrink-0 rounded-full bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-600">삭제</button>` : ''}
                    </div>
                  `).join('') : `<p class="py-5 text-center text-[12px] text-[#475569]">${state.lessonSearch ? '검색 결과가 없어요.' : '아직 종목 기록이 없어요.'}</p>`}
                </div>
                ${libItems.length > state.lessonLibraryLimit ? '<button type="button" id="lesson-library-more" class="w-full rounded-xl bg-[#F4F6F9] py-2 text-[12px] font-bold text-[#1D4ED8]">종목 더 보기</button>' : ''}
              </div>
            ` : `
              <div class="bg-white rounded-[24px] p-5 space-y-2.5">
                <div class="flex items-center justify-between mb-1">
                  <h3 class="text-[15px] font-bold text-[#111827]">${state.lessonView==="pt"?"PT 수업 종목":state.lessonView==="personal"?"개인운동 종목":"오늘 운동 종목"} (${state.lessonView==="today"?wr.done:lessonDone}/${state.lessonView==="today"?wr.total:lessonRows.length})</h3>
                  <button type="button" id="btn-add-routine" class="tap-scale text-[12px] font-bold px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8]">+ 개인운동 추가</button>
                </div>
                ${state.lessonView!=="pt"&&hasPersonalWorkout ? `
                <div class="flex items-center justify-between gap-2 mb-1">
                  <span id="workout-save-status" class="text-[11px] font-semibold text-[#475569]">세트를 누르면 자동 저장돼요</span>
                  <button type="button" id="workout-save-retry" class="hidden px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 text-[11px] font-bold">↻ 저장 재시도</button>
                </div>
                ` : ''}
                ${lessonRows.length ? lessonRows.map(({r,i}) => {
                  const isHw = r.routineType === 'homework';
                  const done = isRoutineDone(r);
                  const libMatch = state.exerciseLibrary?.[normKey(r.name)];
                  const ownVideoId = r.videoId || r.demoKey || '';
                  const ownVideoUrl = r.videoUrl || '';
                  const matchingVideo = (state.directVideos || []).filter(v => v.id && (!v.state || v.state === 'ready') && [v.name, v.question].some(n => n && normKey(n) === normKey(r.name))).sort((a,b) => (Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0))[0];
                  const ptGuides = isHw ? getHomeworkPtGuides(r.name, state.selectedDate, state.insights) : [];
                  const priorGuide = !ownVideoId && !ownVideoUrl ? ptGuides[0] : null;
                  const guideVideoId = ownVideoId || (!ownVideoUrl && (isHw ? priorGuide?.videoId : matchingVideo?.id || libMatch?.videoId)) || '';
                  const guideVideoUrl = ownVideoUrl || (!guideVideoId && (isHw ? priorGuide?.videoUrl : libMatch?.videoUrl)) || '';
                  const guideNote = r.note || (isHw ? priorGuide?.note : libMatch?.note) || '';
                  const showPrevBadge = libMatch && libMatch.lastWeight && libMatch.lastDate && libMatch.lastDate < state.selectedDate;
                  return `
                    <div class="p-3.5 rounded-2xl bg-[#F4F6F9] flex items-start justify-between gap-2">
                      <button type="button" data-gtitle="${escapeHtml(r.name || '운동')}" data-gnote="${escapeHtml(guideNote)}" data-guide-ridx="${i}" data-guide-pt="${priorGuide ? '0' : '-1'}" data-gvid="${escapeHtml(guideVideoUrl)}" data-gvidid="${escapeHtml(guideVideoId)}" class="routine-guide-btn tap-scale flex-1 min-w-0 text-left">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full ${isHw ? 'bg-[#F0FDFA] text-[#0F766E]' : 'bg-[#EFF6FF] text-[#1D4ED8]'}">${isHw ? '개인운동' : 'PT 수업'}</span>
                          <p class="text-[14px] font-bold text-[#111827]">${String(i + 1).padStart(2, '0')}. ${escapeHtml(r.name || '운동')}</p>
                        </div>
                        ${showPrevBadge ? `<p class="text-[11px] font-bold text-[#0F766E] mt-1">📌 직전 참고: ${escapeHtml(libMatch.lastWeight)}kg${libMatch.lastReps ? '×' + escapeHtml(libMatch.lastReps) + '회' : ''} (${escapeHtml(libMatch.lastDate.slice(5))})</p>` : ''}
                        <p class="text-[12px] font-semibold text-[#475569] mt-1">${escapeHtml(r.weight||r.setDetails?.[0]?.weight||'—')}kg · ${escapeHtml(r.reps||r.setDetails?.[0]?.reps||'12')}회 · ${Math.max(1,Number(r.sets)||r.completedSets?.length||3)}세트</p>
                        ${String(r.note || (isHw ? priorGuide?.note : '') || '').trim() ? `<div class="mt-2 rounded-xl bg-[#EFF6FF] p-2.5"><span class="text-[11px] font-bold text-[#1D4ED8]">${r.note?'코치 핵심 큐잉':'지난 PT 핵심 큐잉'}</span><p class="text-[13px] font-semibold text-[#111827] mt-1" style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(r.note || priorGuide?.note || '')}</p></div>` : ''}
                        ${priorGuide ? `<div class="mt-2 rounded-xl bg-white border border-[#DBEAFE] p-2.5 flex items-center gap-2"><span aria-hidden="true" class="shrink-0 w-8 h-8 rounded-lg hero-navy text-white flex items-center justify-center">▶</span><div class="min-w-0"><span class="block text-[12px] font-extrabold text-[#1D4ED8]">지난 PT 수업 영상 보기 ›</span><span class="block text-[11px] text-[#475569]">${escapeHtml(priorGuide.date)} 수업${ptGuides.length>1?' · 이전 영상 '+(ptGuides.length-1)+'개':''}</span></div></div>` : guideVideoId || guideVideoUrl ? '<span class="inline-block mt-1.5 text-[11px] font-bold text-[#1D4ED8]">자세 · 영상 보기 ›</span>' : '<span class="inline-block mt-1.5 text-[11px] font-bold text-[#1D4ED8]">자세 보기 ›</span>'}
                      </button>
                      ${isHw ? `
                      <div class="shrink-0 mt-1 flex flex-col gap-1.5">
                        <span class="text-[10px] text-[#475569] font-bold text-center">개인운동 세트</span>
                        <button type="button" data-ridx="${i}" class="routine-toggle tap-scale px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${r.completedSets?.length >= Math.max(1,Number(r.sets)||3) && r.completedSets.slice(0,Math.max(1,Number(r.sets)||3)).every(Boolean) ? 'card-teal text-white' : 'bg-white text-[#0F766E] shadow-sm'}">${r.completedSets?.length >= Math.max(1,Number(r.sets)||3) && r.completedSets.slice(0,Math.max(1,Number(r.sets)||3)).every(Boolean) ? '세트 완료 ✓' : '모두 체크'}</button>
                        <div class="flex flex-wrap gap-1 max-w-[98px] justify-end">${Array.from({length:Math.min(12,Math.max(1,Number(r.sets)||r.completedSets?.length||3))},(_,si)=>`<button type="button" data-set-ridx="${i}" data-set-idx="${si}" aria-label="${si+1}세트 완료 상태 변경" class="routine-set-toggle tap-scale w-7 h-7 rounded-lg text-[10px] font-extrabold ${r.completedSets?.[si]?'bg-[#0F766E] text-white':'bg-white text-[#475569] border border-[#CBD5E1]'}">${r.completedSets?.[si]?'✓':si+1}</button>`).join('')}</div>
                      </div>
                      ` : '<span class="shrink-0 px-2.5 py-1.5 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-bold">수업 완료</span>'}
                    </div>
                  `;
                }).join('') : `<div class="py-8 text-center text-[13px] text-[#6B7280]">${state.lessonView==='pt'?'이 날짜의 PT 수업 기록이 없어요.':"등록된 루틴이 아직 없어요. 상단 + 개인운동 추가로 직접 기록해 보세요!"}</div>`}
              </div>
            `}

            ${renderMemberVideoLibrary()}
          </div>
        `;
      }

      if (state.memberTab === 'diet') {
        return `
          <div class="space-y-3.5">
            <div class="card-teal rounded-[24px] p-5 text-white">
              <p class="text-[12px] font-bold text-white/80">오늘 섭취 칼로리</p>
              <p class="text-[28px] font-extrabold tabular-nums mt-1">${ds.kcal.toLocaleString()} <span class="text-[14px] font-medium text-white/80">/ ${state.targetKcal.toLocaleString()} kcal</span></p>
              ${state.record.feedback?.diet ? `<p class="mt-2.5 p-2.5 rounded-xl bg-white/15 text-[12px]">공통 식단 피드백 (끼니 미지정): "${escapeHtml(state.record.feedback.diet)}"</p>` : ''}
            </div>
            ${renderWaterWidget(ds)}
            ${[['breakfast', '아침'], ['lunch', '점심'], ['dinner', '저녁'], ['snack', '간식']].map(([key, label]) => {
              const ml = state.record.diet[key] || {};
              const hasPhoto = Array.isArray(ml.photos) && ml.photos.length > 0;
              const logged = !!(String(ml.desc || '').trim() || Number(ml.cal) > 0 || hasPhoto);
              return `
                <div class="bg-white rounded-[22px] p-4 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <p class="text-[15px] font-bold text-[#111827]">${label}</p>
                      <p class="text-[12px] text-[#6B7280] mt-0.5">${escapeHtml(ml.desc || '아직 기록 전이에요')}</p>
                      ${logged && Number(ml.cal) > 0 ? `<p class="text-[11px] font-bold text-[#0F766E] mt-1">${Number(ml.cal).toLocaleString()} kcal · 저장됨</p>` : ''}
                    </div>
                    <div class="shrink-0 flex flex-col items-end gap-1">
                      <button type="button" data-mkey="${key}" data-mlabel="${label}" aria-label="${label} 식단 ${logged ? '수정하기' : '기록하기'}" class="meal-btn tap-scale px-3.5 py-2 rounded-full text-[12px] font-bold ${logged ? 'bg-[#EFF6FF] text-[#1D4ED8]' : 'hero-navy text-white'}">${logged ? '✎ 수정하기' : '+ 기록하기'}</button>
                      <button type="button" data-prevmeal-key="${key}" data-prevmeal-label="${label}" class="meal-yesterday-btn tap-scale px-1 py-0.5 text-[#64748B] text-[10px] font-medium underline underline-offset-2">↺ 어제 기록</button>
                    </div>
                  </div>
                  ${extractPhotoSrc(ml) ? `
                    <div class="flex items-center justify-between gap-3 rounded-xl bg-[#F8FAFC] p-2">
                      <div class="flex flex-wrap items-center gap-2 min-w-0">
                        ${extractPhotoSources(ml).map((src,i)=>renderDirectOrImg(src,label+' 식단 '+(i+1),state.memberName,'w-10 h-10 shrink-0 object-cover rounded-lg')).join('')}
                        <span class="text-[11px] font-medium text-[#475569]">식단 사진 첨부됨 ✓</span>
                      </div>
                      <button type="button" data-meal-photo-key="${key}" data-meal-photo-label="${label}" class="member-photo-delete-btn tap-scale shrink-0 px-2.5 py-2 rounded-lg text-red-600 text-[11px] font-bold">사진 삭제</button>
                    </div>
                  ` : ''}
                  ${state.record.mealReview?.[key]?.checkedAt && !state.record.mealReview[key].invalidated ? `<div class="rounded-xl bg-[#F0FDFA] p-2.5 text-[12px] font-bold text-[#0F766E]">✓ 신명진 트레이너가 확인했어요.<span class="block mt-1 font-medium text-[11px]">${escapeHtml(new Date(state.record.mealReview[key].checkedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}))}</span></div>` : ''}
                  ${state.record.mealFeedback?.[key] ? `<div class="rounded-xl bg-[#F0FDFA] p-3"><p class="text-[11px] font-bold text-[#0F766E]">명진 트레이너의 ${label} 피드백</p><p class="mt-1 text-[13px] whitespace-pre-wrap text-[#111827]">${escapeHtml(state.record.mealFeedback[key])}</p></div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      if (state.memberTab === 'body') {
        const w = state.insights?.weekly?.current || { days: 0, sets: 0, exercises: 0 };
        const imps = state.insights?.weekly?.improvements || [];
        return `
          <div class="space-y-3.5">
            <section class="rounded-[24px] bg-white border border-gray-200 p-4 flex items-center justify-between gap-3">
              <div><h2 class="text-[16px] font-bold">체중 기록</h2><p class="text-[12px] text-gray-500">날짜별 기록 · 7일 / 30일 변화</p></div>
              <button id="fit-open-weight" class="px-3 py-2.5 rounded-xl hero-navy text-white text-[12px] font-bold">기록 ›</button>
            </section>
            <section class="rounded-[24px] bg-[#EFF6FF] border border-[#DBEAFE] p-4 flex items-center justify-between gap-3">
              <div class="min-w-0"><p class="text-[11px] font-bold text-[#1D4ED8]">MY PROGRESS</p><h2 class="text-[16px] font-extrabold text-[#0F172A] mt-1">나의 4주 변화 리포트</h2><p class="text-[11px] text-[#475569] mt-1">운동 기록 · 움직임 평가 · 영상 비교</p></div>
              <button id="fit-open-report" class="shrink-0 px-3 py-2.5 hero-navy rounded-xl text-white text-[12px] font-bold">보기 ›</button>
            </section>
            <section class="bg-white rounded-[24px] p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] space-y-3">
              <div class="flex items-center justify-between">
                <div><h2 class="text-[16px] font-bold text-[#111827]">주간 운동 리듬</h2><p class="text-[11px] text-[#6B7280] mt-0.5">이번 주 출석 ${state.insights?.careSummary?.workoutDays || 0}일 기록됨</p></div>
                <span class="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8]">${w.sets || 0}세트 누적</span>
              </div>
              ${weeklyCurveSvg()}
            </section>
            ${(() => {
              const vol = computeTodayVolumeFun();
              return `
                <div class="hero-navy rounded-[24px] p-5 text-white flex items-center justify-between gap-3">
                  <div>
                    <span class="text-[10px] font-extrabold text-[#5EEAD4]">TODAY'S LIFT VOLUME</span>
                    <p class="text-[20px] font-extrabold mt-0.5 tabular-nums">${vol.totalKg.toLocaleString()}kg 들어 올렸어요</p>
                    <p class="text-[12px] font-bold text-white/85 mt-0.5">${vol.analogy}</p>
                  </div>
                  <button type="button" id="btn-body-ounwan" class="tap-scale shrink-0 px-3 py-2 rounded-xl bg-[#5EEAD4] text-[#0F172A] text-[11px] font-extrabold">오운완 카드</button>
                </div>
              `;
            })()}
            <div class="bg-white rounded-[24px] p-5 space-y-3">
              <div class="flex items-center justify-between">
                <h2 class="text-[16px] font-bold text-[#111827]">이번 주 성장 요약</h2>
              </div>
              <div class="grid grid-cols-3 gap-2 text-center">
                <div class="p-3 rounded-2xl bg-[#F4F6F9]"><p class="text-[11px] text-[#6B7280]">운동 일수</p><p class="text-[18px] font-extrabold text-[#1D4ED8] mt-0.5">${w.days}일</p></div>
                <div class="p-3 rounded-2xl bg-[#F4F6F9]"><p class="text-[11px] text-[#6B7280]">완료 세트</p><p class="text-[18px] font-extrabold text-[#111827] mt-0.5">${w.sets}세트</p></div>
                <div class="p-3 rounded-2xl bg-[#F4F6F9]"><p class="text-[11px] text-[#6B7280]">식단 기록</p><p class="text-[18px] font-extrabold text-[#0F766E] mt-0.5">${state.insights?.careSummary?.dietDays || 0}일</p></div>
              </div>
              ${imps.length ? `
                <div class="pt-2 space-y-1.5">
                  <p class="text-[12px] font-bold text-[#1D4ED8]">지난주 대비 증량 성공 (눌러서 공유 카드)</p>
                  ${imps.map((it, idx) => `<button type="button" data-pridx="${idx}" class="pr-item-btn tap-scale w-full p-3 rounded-xl bg-[#EFF6FF] flex justify-between text-[13px]"><span class="font-bold text-[#111827]">🏆 ${escapeHtml(it.name)}</span><span class="font-bold text-[#1D4ED8]">${it.previous}kg → ${it.current}kg ›</span></button>`).join('')}
                </div>
              ` : `<div class="py-5 text-center text-[12px] text-[#6B7280] bg-[#F4F6F9] rounded-2xl">꾸준히 중량을 기록하면 지난주 대비 성장 그래프가 자동으로 채워져요!</div>`}
            </div>

            ${(() => {
              const fatKg = Math.max(0, Number(state.bodyValue.fatLostKg) || 0);
              const musKg = Math.max(0, Number(state.bodyValue.muscleGainedKg) || 0);
              const fatVal = Math.round(fatKg * 77); // 만원 단위 (지방 1kg = 7,700kcal → 77만원)
              const musVal = Math.round(musKg * 150); // 만원 단위 (근육 1kg = 2~3개월 근력·단백질·대사연금 → 150만원)
              const totalVal = fatVal + musVal;
              return `
                <section class="bg-white rounded-[24px] p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] space-y-3.5">
                  <div class="flex items-center justify-between gap-2">
                    <div>
                      <span class="text-[10px] font-extrabold text-[#0F766E] uppercase tracking-wider">BODY ASSET VALUE</span>
                      <h2 class="text-[16px] font-extrabold text-[#111827] mt-0.5">내 몸 자산 가치 리포트 💰</h2>
                    </div>
                    <button type="button" id="btn-copy-bodyval" class="tap-scale px-3 py-1.5 rounded-xl bg-[#F0FDFA] text-[#0F766E] text-[11px] font-extrabold">자랑 복사</button>
                  </div>
                  <div class="p-4 rounded-2xl card-teal text-white space-y-1">
                    <p class="text-[11px] font-bold text-white/85">지방 1kg = 77만원 · 근육 1kg = 150만원 환산</p>
                    <p id="bv-total-text" class="text-[24px] font-extrabold tabular-nums">총 +${totalVal.toLocaleString()}만원 벌었어요!</p>
                    <p id="bv-sub-text" class="text-[12px] text-white/90">체지방 -${fatKg}kg (${fatVal.toLocaleString()}만원) · 골격근 +${musKg}kg (${musVal.toLocaleString()}만원)</p>
                  </div>
                  <div class="p-3 rounded-2xl bg-[#F0FDFA] text-[11px] text-[#0F766E] space-y-1 leading-relaxed">
                    <p>• <strong>지방 1kg = 77만원</strong>: 7,700kcal를 참아내고 태워 내 몸에서 덜어낸 2주의 노력 값</p>
                    <p>• <strong>근육 1kg = 150만원</strong>: 2~3개월 땀으로 만든 지치지 않는 체력 · 대사 엔진</p>
                  </div>
                  <div class="grid grid-cols-2 gap-2.5">
                    <div class="p-3 rounded-2xl bg-[#F4F6F9]">
                      <label class="text-[11px] font-bold text-[#4B5563] block mb-1">감량한 체지방 (kg)</label>
                      <input id="bv-fat-inp" type="number" step="0.1" min="0" value="${fatKg || ''}" placeholder="예: 1.5" class="w-full bg-white rounded-xl px-3 py-2 text-[14px] font-extrabold text-[#111827] tabular-nums focus:outline-none" />
                    </div>
                    <div class="p-3 rounded-2xl bg-[#F4F6F9]">
                      <label class="text-[11px] font-bold text-[#4B5563] block mb-1">늘어난 골격근 (kg)</label>
                      <input id="bv-mus-inp" type="number" step="0.1" min="0" value="${musKg || ''}" placeholder="예: 0.8" class="w-full bg-white rounded-xl px-3 py-2 text-[14px] font-extrabold text-[#1D4ED8] tabular-nums focus:outline-none" />
                    </div>
                  </div>
                </section>
              `;
            })()}
          </div>
        `;
      }

      const memos = state.record.memos || [];
      const feedbackNotes = [...new Set([state.record.headerMessage,state.record.feedback?.workout,state.record.feedback?.diet].map(v=>String(v||'').trim()).filter(Boolean))];
      return `
        <div class="space-y-3.5">
          <div class="bg-white rounded-[24px] p-5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-[16px] font-bold text-[#111827]">코치 · 회원 메모</h2>
              <label class="tap-scale px-3 py-1.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-extrabold cursor-pointer">
                <input id="member-vid-upload" type="file" accept="video/mp4,video/quicktime,video/webm,video/*,.m4v" class="hidden" />
                <span>📹 자세 영상 올리기</span>
              </label>
            </div>
            <label class="inline-flex tap-scale px-3 py-1.5 rounded-full bg-[#F4F6F9] text-[#1D4ED8] text-[11px] font-bold cursor-pointer">
              <input id="member-vid-file" type="file" class="hidden" />
              <span>파일에서 영상 선택</span>
            </label>
            ${[['breakfast','아침'],['lunch','점심'],['dinner','저녁'],['snack','간식']].filter(([k])=>state.record.mealFeedback?.[k]).map(([k,label])=>`<div class="p-3 rounded-xl bg-[#F0FDFA]"><p class="text-xs font-bold text-[#0F766E]">${label} 식단 피드백</p><p class="text-sm mt-1">${escapeHtml(state.record.mealFeedback[k])}</p></div>`).join('')}
            ${feedbackNotes.map(note=>`<div class="p-3.5 rounded-2xl bg-[#EFF6FF]"><p class="text-[11px] font-bold text-[#1D4ED8]">코치 피드백</p><p class="text-[13px] text-[#374151] mt-1">${escapeHtml(note)}</p></div>`).join('')}
            ${memos.length ? memos.map(f => `
              <div class="p-3.5 rounded-2xl ${f.from === 'trainer' ? 'bg-[#EFF6FF]' : 'bg-[#F4F6F9]'}">
                <div class="flex justify-between text-[11px] mb-1">
                  <span class="font-bold ${f.from === 'trainer' ? 'text-[#1D4ED8]' : 'text-[#111827]'}">${f.from === 'trainer' ? '명진 트레이너' : escapeHtml(state.memberName) + ' 회원님'}</span>
                  <span class="text-[#9CA3AF]">${escapeHtml(f.time || '')}</span>
                </div>
                <p class="text-[13px] text-[#374151]">${escapeHtml(f.text || '')}</p>
              </div>
            `).join('') : '<p class="text-[13px] text-[#6B7280] py-4 text-center">코치님께 궁금한 점을 편하게 남겨보세요.</p>'}
            <form id="memo-form" class="pt-2 flex gap-2">
              <input id="memo-inp" type="text" placeholder="코치님께 질문을 남겨보세요" class="flex-1 text-[13px] px-3.5 py-2.5 rounded-2xl bg-[#F4F6F9] focus:outline-none" />
              <button type="submit" class="px-4 py-2.5 rounded-2xl hero-navy text-white text-[13px] font-bold">전송</button>
            </form>
          </div>
        </div>
      `;
    }

    // --- Coach View (Slim 2-Tab Cockpit) ---
    let coachPrefsServer=new Map(),coachPrefsLogin=-1,coachPrefsRequest=0;
    function coachLocalPrefs(){const rows=coachPrefsLogin===coachLoginVersion?[...coachPrefsServer.values()]:[];return {favorites:rows.filter(v=>v.favorite).map(v=>v.name),last:rows.filter(v=>v.last).sort((a,b)=>String(b.last).localeCompare(String(a.last)))[0]?.name};}
    async function loadCoachPrefs(){const login=coachLoginVersion,request=++coachPrefsRequest;
      const result=await postRecords({action:'coachPrefsList',date:state.selectedDate,password:state.trainerPassword});
      if(result?.status!=='success'||!Array.isArray(result.prefs))throw Error('설정 조회 실패');
      if(login!==coachLoginVersion||request!==coachPrefsRequest)return;
      coachPrefsServer=new Map(result.prefs.map(p=>[p.name,p]));coachPrefsLogin=login;
    }
    async function saveCoachPref(member,patch){if(state.appMode!=='coach'||!state.trainerPassword||!state.isLive)throw Error('코치 로그인 필요');const login=coachLoginVersion;++coachPrefsRequest;
      const result=await postRecords({action:'coachPrefsSave',date:state.selectedDate,password:state.trainerPassword,member,...patch});
      if(result?.status!=='success'||!result.pref)throw Error('설정 저장 실패');
      if(login!==coachLoginVersion||state.appMode!=='coach')throw Error('코치 로그인 만료');
      if(coachPrefsLogin!==login){coachPrefsServer=new Map();coachPrefsLogin=login;}
      coachPrefsServer.set(member,result.pref);return result.pref;
    }
    let coachReturnScroll=null;
    function coachAutomationTasks(list,date) {
      const tasks=[];
      const add=(m,type,label,queue,priority)=>tasks.push({name:m.name,type,label,queue,priority});
      for(const m of list){
        if(!m?.name)continue;
        if(m.pendingDiet)add(m,'diet','식단 피드백','diet',1);
        if(m.pendingWorkout)add(m,'workout','운동 피드백','workout',1);
        if(Number(m.directPendingVideos)>0)add(m,'video','영상 확인 '+Number(m.directPendingVideos)+'건','exercise',2);
        if(m.ptScheduled&&!m.ptCompleted)add(m,'pt','PT '+(m.ptTime||'시간 미정')+' · 수업 준비 / 일지 확인','exercise',0);
        if(m.lastDate&&daysBetween(m.lastDate,date)>=4)add(m,'dormant','최근 기록 '+daysBetween(m.lastDate,date)+'일 전','',3);
      }
      return tasks.sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name,'ko'));
    }
    function openCoachAutomation() {
      if(state.appMode!=='coach'||!state.isLive||!state.trainerPassword)return;
      const date=state.selectedDate,login=coachLoginVersion;
      const tasks=coachAutomationTasks(state.trainerOverview||[],date);
      const verified=state.coachNativeOverview&&state.coachOverviewDate===date&&!state.coachOverviewStatus;
      const count=type=>tasks.filter(x=>x.type===type).length;
      const rows=tasks.map((t,i)=>`<button type="button" data-auto-task="${i}" class="tap-scale w-full rounded-xl bg-[#F4F6F9] p-3 text-left flex items-center justify-between gap-2"><span><strong class="block text-[14px] text-[#111827]">${escapeHtml(t.name)} 회원님</strong><span class="text-[12px] text-[#475569]">${escapeHtml(t.label)}</span></span><span class="text-[12px] font-bold text-[#1D4ED8]">열기 ›</span></button>`).join('');
      openModal('AI 업무센터',`
        <div id="coach-auto-center" class="space-y-3">
          <section class="hero-navy rounded-[24px] p-4 text-white space-y-2">
            <p class="text-[12px] font-bold text-white/75">${escapeHtml(date)} · 자동 업무 분류</p>
            <h2 class="text-[20px] font-extrabold">${tasks.length}건의 관리 업무</h2>
            <p class="text-[12px] text-white/90">${verified?'현재 회원 현황 기준':'현재 화면에 불러온 기록만 기준 · 일부 미확인'}</p>
            <p class="text-[13px] font-bold">수업 ${count('pt')} · 식단 ${count('diet')} · 운동 ${count('workout')} · 영상 ${count('video')} · 관리 ${count('dormant')}</p>
          </section>
          <button id="coach-auto-quick" type="button" class="tap-scale w-full rounded-xl hero-navy p-3 text-white text-sm font-bold">수업 일지 빠른 등록 · 음성 받아쓰기 / 텍스트</button>
          <section class="rounded-2xl bg-white p-3 shadow-sm space-y-2"><h3 class="text-[14px] font-extrabold">AI 운영 브리핑</h3><p id="coach-auto-briefing" class="text-[13px] text-[#475569]" role="status">브리핑을 불러오는 중…</p></section>
          <section class="rounded-2xl bg-white p-3 shadow-sm space-y-2">
            <div class="flex items-center justify-between"><h3 class="text-[14px] font-extrabold">자동 운영 점검</h3><button type="button" id="coach-auto-run" class="rounded-xl bg-[#F4F6F9] p-2 text-[12px] font-bold">지금 점검</button></div>
            <div id="coach-auto-report" role="status" class="space-y-2 text-[12px] text-[#475569]">최근 예약 점검 결과를 불러오는 중…</div>
            <p class="text-[11px] text-[#475569]">매일 12시 예약 점검 · 영상은 최근 R2 영상 최대 12개 저장 상태만 확인 (재생 검증 아님). 회원 기록은 변경하지 않습니다.</p>
          </section>
          <section class="rounded-2xl bg-white p-3 shadow-sm space-y-2"><h3 class="text-[14px] font-extrabold">우선 처리 업무</h3>${rows||'<p class="text-[12px] text-[#475569]">현재 불러온 기록에서는 분류된 업무가 없습니다.</p>'}</section>
          <p class="text-[11px] text-[#475569]">업무 분류와 피드백 초안은 기록 기반입니다. AI 브리핑은 매일 별도로 생성되며, 회원 피드백은 자동 발송하지 않습니다.</p>
        </div>`,true);
      const root=document.getElementById('coach-auto-center');
      const current=()=>root?.isConnected&&document.getElementById('modal-backdrop').classList.contains('flex')&&state.appMode==='coach'&&coachLoginVersion===login;
      const status=document.getElementById('coach-auto-report');
      const briefing=document.getElementById('coach-auto-briefing');
      const btn=document.getElementById('coach-auto-run');
      let busy=false;
      const load=async(run)=>{
        if(busy||!current())return;
        busy=true;btn.disabled=true;
        status.textContent=run?'실시간 점검 중…':'최근 예약 점검 결과를 불러오는 중…';
        try{
          const result=await postRecords({action:'coachAutomationStatus',date,password:state.trainerPassword,run});
          if(!current())return;
          briefing.textContent=result?.briefing?.briefing || (result?.briefingStatus==='unavailable'?'브리핑 연결 실패 · 미확인':'선택 날짜의 AI 브리핑은 아직 생성되지 않았어요.');
          const r=result?.report;
          if(!r){status.textContent='저장된 예약 점검 결과가 아직 없습니다. 지금 점검을 눌러 확인할 수 있어요.';return;}
          const c=r.checks||{},m=c.members,mag=c.magazine,media=c.media;
          const stamp=new Date(r.checkedAt);
          const when=Number.isFinite(+stamp)?stamp.toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'시간 미확인';
          const lines=[
            '회원 기록: '+(m?.status==='checked'?m.members+'명 분석 · 최근 7일 활동 '+m.weeklyActive+'명':'미검증'),
            '매거진: '+(mag?.status==='checked'?mag.published+'편 · '+(mag.missing.length?'누락 '+mag.missing.join(', '):'필수 카테고리 모두 확인'):'미검증'),
            '영상 저장: '+(media?.status==='checked'&&media.sample>0?media.sample+'개 표본 · 누락 '+media.missing+' · 크기 불일치 '+media.sizeMismatch+' · 미확인 '+media.unavailable:media?.status==='checked'?'대상 표본 없음 · 미검증':'미검증')
          ];
          status.innerHTML='<p class="font-bold">'+escapeHtml((run?'실시간':'예약')+' 점검 · '+r.date+' · '+when)+'</p>'+lines.map(line=>'<p>'+escapeHtml(line)+'</p>').join('');
        }catch{if(current()){status.textContent='점검 실패 · 정상 여부는 미확인입니다. 다시 시도해 주세요.';briefing.textContent='브리핑 요청 실패 · 미확인';}}
        finally{busy=false;if(current())btn.disabled=false;}
      };
      root.querySelectorAll('[data-auto-task]').forEach(b=>b.addEventListener('click',()=>{
        if(!current())return;const task=tasks[Number(b.dataset.autoTask)];if(task)openCoachDetailSheet(task.name,date,task.queue);
      }));
      document.getElementById('coach-auto-quick').addEventListener('click',()=>{if(current()){closeModal();document.getElementById('coach-quick-registration')?.click();}});
      btn.addEventListener('click',()=>load(true));
      void load(false);
    }
    function renderCoachView() {
      const prefs=coachLocalPrefs();const favorites=Array.isArray(prefs.favorites)?prefs.favorites:[];
      if (state.isLive && state.coachOverviewDate !== state.selectedDate && state.coachOverviewStatus) {
        const loading = state.coachOverviewStatus === 'loading';
        const login = state.coachOverviewStatus === 'login';
        return `
          <section role="status" class="rounded-2xl bg-white p-5 space-y-3">
            <h2 class="text-base font-extrabold text-[#0F172A]">${loading ? '선택한 날짜의 현황을 불러오는 중이에요'
              : login ? '코치 로그인이 필요해요' : '선택한 날짜의 현황을 불러오지 못했어요'}</h2>
            ${loading ? '<div class="fit-coach-loading" aria-hidden="true"><div class="skeleton fit-skel-line fit-skel-medium"></div><div class="skeleton fit-skel-body"></div><div class="skeleton fit-skel-line fit-skel-short"></div></div>' : `<button type="button" id="coach-refresh-overview" class="tap-scale rounded-xl hero-navy px-4 py-2 text-sm font-bold text-white">
              ${login ? '다시 로그인' : '다시 불러오기'}</button>`}
          </section>
        `;
      }
      const list = state.trainerOverview || [];
      const isPending = m => Boolean(m.pendingWorkout || m.pendingDiet || Number(m.directPendingVideos || 0) > 0);
      const isDormant = m => daysBetween(m.lastDate, state.selectedDate) >= 4;

      const pendingList = list.filter(isPending);
      const pendingDietList = list.filter(m => Boolean(m.pendingDiet));
      const pendingWorkoutList = list.filter(m => Boolean(m.pendingWorkout));
      const todayList = list.filter(m => m.activeToday);
      const dormantList = list.filter(isDormant);
      const videoWaiting = list.reduce((n, m) => n + (Number(m.directPendingVideos) || 0), 0);
      const pendingVideoMembers = list.filter(m => Number(m.directPendingVideos || 0) > 0);
      const weeklyActiveMembers = list.filter(m => Number(m.weeklyActiveDays || 0) > 0).length;
      const scheduled = list.filter(m=>m.ptScheduled===true).sort((a,b)=>String(a.ptTime||'99:99').localeCompare(String(b.ptTime||'99:99')) || a.name.localeCompare(b.name,'ko'));

      if (state.coachTab === 'coaching') {
        let filtered = list;
        if (state.coachFilter === 'favorites') filtered=list.filter(m=>favorites.includes(m.name));
        else if (state.coachFilter === 'pending') filtered = pendingList;
        else if (state.coachFilter === 'diet') filtered = pendingDietList;
        else if (state.coachFilter === 'workout') filtered = pendingWorkoutList;
        else if (state.coachFilter === 'today') filtered = todayList;
        else if (state.coachFilter === 'dormant') filtered = dormantList;
        else if (state.coachFilter === 'videos') filtered = pendingVideoMembers;
        else if (state.coachFilter === 'pt-missing') filtered = scheduled.filter(m=>!m.ptCompleted);

        // Sort so pending feedback members always come first
        const sorted = [...filtered].sort((a, b) => {
          const fav=Number(favorites.includes(b.name))-Number(favorites.includes(a.name));if(fav)return fav;
          const ap = isPending(a) ? 1 : 0;
          const bp = isPending(b) ? 1 : 0;
          if (ap !== bp) return bp - ap;
          const av = Number(a.directPendingVideos) || 0, bv = Number(b.directPendingVideos) || 0;
          if (av !== bv) return bv - av;
          return (b.activeToday ? 1 : 0) - (a.activeToday ? 1 : 0);
        });

        return `
          <div class="space-y-3.5">
            <section class="bg-white rounded-[24px] p-4 space-y-2.5 shadow-sm"><div class="flex items-center justify-between"><h2 class="text-[16px] font-extrabold text-[#111827]">${state.selectedDate === getTodayKST() ? '오늘의 PT 수업' : '선택 날짜 PT 수업'}</h2><span class="text-[12px] font-bold text-[#475569]">${scheduled.length}명</span></div>${state.isLive && state.trainerPassword ? `              <button type="button" id="coach-quick-registration"
                class="fit-coach-quick-action tap-scale flex w-full items-center justify-between gap-3 rounded-2xl hero-navy px-4 py-3 text-left text-white">
                <span class="text-[14px] font-extrabold">수업 중 빠른 기록</span>
                <span id="coach-quick-queue-status" class="text-[11px] font-bold text-white/90">${coachQuickSession.pending?(coachQuickSession.pending.running?'영상 전송 중':'이어서 등록'):'열기'}</span>
              </button>` : ''}${scheduled.length ? scheduled.map(m=>`<button type="button" data-coach-search-name="${escapeHtml(m.name)}" ${m.name.includes(state.coachSearch || '') ? '' : 'style="display:none"'} data-cname="${escapeHtml(m.name)}" class="c-detail-btn tap-scale w-full flex items-center gap-3 bg-[#F4F6F9] rounded-xl px-3 py-3 text-left"><span class="text-[14px] font-extrabold text-[#1D4ED8] shrink-0">${escapeHtml(m.ptTime||'시간 미정')}</span><span class="flex-1 min-w-0 text-[14px] font-bold text-[#111827]">${escapeHtml(m.name)} 회원님</span><span class="text-[11px] font-bold text-[#0F766E] shrink-0">${m.ptCompleted ? '일지 보기 ›' : '일지 작성 ›'}</span></button>`).join('') : '<p class="text-[12px] text-[#475569]">등록된 PT 일정이 없습니다.</p>'}</section>
            ${state.isLive&&state.trainerPassword?`<button id="coach-journal-notices" type="button" class="tap-scale w-full rounded-2xl bg-white shadow-sm p-3 flex items-center justify-between gap-3 text-left"><span class="font-extrabold text-[13px] text-[#172B46]">일지 카카오톡 안내</span><span id="coach-journal-notice-count" class="rounded-xl bg-[#FEE500] text-[#191919] px-3 py-2 text-[12px] font-bold">${readJournalNotices().filter(row=>row.status==='pending').length}건 대기</span></button>`:''}
            <section class="hero-navy rounded-[26px] p-5 text-white space-y-3.5">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 text-[#5EEAD4]">${state.selectedDate} 코칭 브리핑</span>
                <button type="button" id="coach-refresh-overview" class="tap-scale text-[11px] font-bold bg-white/15 text-white px-3 py-2 rounded-xl">↻ 새로고침</button>
                <span class="text-[11px] font-semibold text-white/75">전체 ${list.length}명</span>
              </div>
              <h1 class="text-[21px] font-extrabold leading-snug">
                ${pendingList.length ? `피드백 대기 ${pendingList.length}명부터<br/>바로 확인해 보세요` : `오늘 피드백 대기가 모두 완료되었어요 👍`}
              </h1>
              <div class="grid grid-cols-5 gap-1">
                ${[
                  ['pending', '처리 필요', pendingList.length],
                  ['videos', '영상 대기', videoWaiting],
                  ['pt-missing', '일지 미작성', scheduled.filter(m=>!m.ptCompleted).length],
                  ['dormant', '4일+ 미접속', dormantList.length],
                  ['all', '전체', list.length]
                ].map(([fid, label, cnt]) => `
                  <button type="button" data-cfilter="${fid}" class="c-filter-btn tap-scale py-2 px-1 rounded-2xl text-center transition ${state.coachFilter === fid ? 'bg-white text-[#1E3A8A] shadow-md' : 'bg-white/10 text-white'}">
                    <p class="text-[16px] font-extrabold tabular-nums leading-none">${cnt}</p>
                    <p class="text-[9px] font-bold mt-1 opacity-85 leading-tight">${label}</p>
                  </button>
                `).join('')}
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-cfilter="today" class="c-filter-btn rounded-full bg-white/10 px-3 py-2 text-xs font-bold">오늘 기록 ${todayList.length}명</button>
                <button type="button" data-cfilter="diet" aria-pressed="${state.coachFilter === 'diet'}" class="c-filter-btn tap-scale rounded-full px-3 py-2 text-[12px] font-bold ${state.coachFilter==='diet'?'bg-white text-[#1E3A8A]':'bg-white/15 text-white'}">🍽 식단 미확인 ${pendingDietList.length}명</button>
                <button type="button" data-cfilter="workout" aria-pressed="${state.coachFilter === 'workout'}" class="c-filter-btn tap-scale rounded-full px-3 py-2 text-[12px] font-bold ${state.coachFilter==='workout'?'bg-white text-[#1E3A8A]':'bg-white/15 text-white'}">🏋 운동 미답변 ${pendingWorkoutList.length}명</button>
              </div>
              <div class="rounded-xl bg-white/10 px-3 py-2.5 text-[11px] text-white/90">
                <span class="font-bold text-[#5EEAD4]">최근 7일 체크인</span>
                <span class="ml-1">활동 회원 ${weeklyActiveMembers}명 · 미답변 영상 ${videoWaiting}개</span>
              </div>
              <p class="text-[10px] text-white/65">미답변 기준은 선택한 날짜의 식단·운동 기록과 아직 피드백 없는 영상입니다.</p>
            </section>

            ${state.isLive && state.trainerPassword ? `
              <button type="button" id="coach-automation-center" class="tap-scale flex w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left shadow-sm text-[#1E3A8A]">
                <span><strong class="block text-[14px] font-extrabold">AI 업무센터</strong><span class="block text-[11px] text-[#475569]">자동 업무 분류 · 운영 점검</span></span>
                <span class="text-[12px] font-bold">${coachAutomationTasks(list,state.selectedDate).length}건 ›</span>
              </button>

            ` : ''}

            <div class="space-y-2.5">
              <button type="button" data-cfilter="favorites" class="c-filter-btn rounded-xl bg-white p-2 text-xs font-bold">★ 즐겨찾기 ${favorites.length}명</button>
              <input id="coach-search-inp" value="${escapeHtml(state.coachSearch || '')}" placeholder="회원 이름 검색" class="w-full text-[13px] px-4 py-3 rounded-2xl bg-white shadow-sm" />
              ${pendingDietList.length ? `<button type="button" id="coach-diet-queue" class="w-full rounded-2xl bg-white p-3 text-left font-bold text-[#0F766E]">식단 대기 ${pendingDietList.length}명 연속 확인 →</button>` : ''}
              ${sorted.length ? sorted.map(m => {
                const pending = isPending(m);
                const gapDays = daysBetween(m.lastDate, state.selectedDate);
                const badges = [];
                if (m.pendingDiet) badges.push('식단 미확인');
                if (m.pendingWorkout) badges.push('운동 피드백');
                if (Number(m.directPendingVideos || 0) > 0) badges.push(`영상 ${m.directPendingVideos}건`);
                if (gapDays >= 4) badges.push(`${gapDays}일 미접속`);
                return `
                  <button type="button" data-cname="${escapeHtml(m.name)}" class="c-detail-btn tap-scale w-full bg-white rounded-[22px] p-4 shadow-sm text-left flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="text-[15px] font-extrabold text-[#111827]">${favorites.includes(m.name)?'★ ':''}${escapeHtml(m.name)}${prefs.last===m.name?' · 최근 관리':''}</span>
                        <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8]">주 ${m.weeklyWorkoutDays || 0}회</span>
                        ${badges.map(bg => `<span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full ${bg.includes('미접속') ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}">${bg}</span>`).join('')}
                      </div>
                      <p class="text-[12px] text-[#6B7280] mt-1">최근 기록: ${escapeHtml(m.lastDate || '없음')}</p>
                      <p class="text-[11px] font-semibold text-[#475569] mt-1">최근 7일 · 운동 ${Number(m.weeklyWorkoutDays)||0}일 / 식단 ${Number(m.weeklyDietDays)||0}일 / 체크인 ${Number(m.weeklyCheckinDays)||0}일${Number(m.weeklyTiredDays)>0 ? ` · 피곤 ${m.weeklyTiredDays}일` : ''}</p>
                    </div>
                    <span class="shrink-0 px-3 py-2 rounded-xl ${pending ? 'hero-navy text-white' : 'bg-[#F4F6F9] text-[#4B5563]'} text-[11px] font-extrabold">
                      ${pending ? '바로 답글 ›' : '상세 ›'}
                    </span>
                  </button>
                `;
              }).join('') : `<div class="bg-white rounded-[22px] p-6 text-center text-[13px] text-[#6B7280]">해당 조건의 회원이 없습니다 👍</div>`}
            </div>
          </div>
        `;
      }

      // Second Coach Tab: '회원 · 매거진'
      return `
        <div class="space-y-3.5">
          <!-- Magazine Management Card -->
          <section class="bg-white rounded-[24px] p-5 shadow-sm space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h2 class="text-[16px] font-extrabold text-[#111827]">FIT-CONNECT 매거진</h2>
                <p class="text-[11px] text-[#6B7280] mt-0.5">회원 홈 상단에 노출 중인 칼럼 ${state.columns.length}건</p>
              </div>
              <button type="button" id="btn-coach-tab-col" class="tap-scale px-3.5 py-2 rounded-xl hero-navy text-white text-[12px] font-extrabold">+ 칼럼 발행</button>
            </div>
            <div class="space-y-1.5">
              ${state.columns.slice(0, 3).map((c, idx) => `
                <button type="button" data-colidx="${idx}" class="mag-item-btn tap-scale w-full p-3 rounded-2xl bg-[#F4F6F9] text-left flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <span class="text-[10px] font-bold text-[#1D4ED8]">#${escapeHtml(c.category || '인사이트')}</span>
                    <p class="text-[14px] font-bold text-[#0F172A] mt-1 leading-[1.5] line-clamp-2 break-keep">${escapeHtml(c.title)}</p>
                  </div>
                  <span class="text-[12px] font-bold text-[#6B7280]">›</span>
                </button>
              `).join('')}
            </div>
          </section>

          <!-- All Members Search & Add -->
          <section class="space-y-2.5">
            <div class="flex items-center gap-2">
              <input id="coach-search-inp" value="${escapeHtml(state.coachSearch)}" placeholder="회원 이름 검색 (${list.length}명)..." class="flex-1 text-[13px] px-4 py-3 rounded-2xl bg-white shadow-sm focus:outline-none" />
              <button type="button" id="btn-add-member" class="tap-scale shrink-0 px-3.5 py-3 rounded-2xl hero-navy text-white text-[12px] font-extrabold shadow-sm">+ 회원 추가</button>
            </div>
            ${list.map(m => `
              <div data-coach-search-name="${escapeHtml(m.name)}" ${m.name.includes(state.coachSearch) ? '' : 'style="display:none"'} class="flex items-center gap-2 bg-white rounded-[22px] p-2 shadow-sm">
              <button type="button" data-cname="${escapeHtml(m.name)}" class="c-detail-btn tap-scale flex-1 min-w-0 p-2 text-left flex items-center justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-[15px] font-bold text-[#111827]">${escapeHtml(m.name)}</span>
                    <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8]">주 ${m.weeklyWorkoutDays || 0}회</span>
                  </div>
                  <p class="text-[12px] text-[#6B7280] mt-0.5">최근 기록: ${escapeHtml(m.lastDate || '없음')}</p>
                  <p class="text-[11px] text-[#475569] mt-1">7일 운동 ${Number(m.weeklyWorkoutDays)||0}일 · 식단 ${Number(m.weeklyDietDays)||0}일 · 체크인 ${Number(m.weeklyCheckinDays)||0}일</p>
                </div>
                <span class="text-[11px] font-bold px-2.5 py-1 rounded-full ${isPending(m) ? 'bg-amber-50 text-amber-700' : 'bg-[#F0FDFA] text-[#0F766E]'}">${isPending(m) ? '피드백 대기 ›' : '상세 보기 ›'}</span>
              </button>
              <button type="button" data-archive-member="${escapeHtml(m.name)}" class="c-archive-btn tap-scale shrink-0 rounded-xl px-2.5 py-2.5 bg-red-50 text-red-700 text-[11px] font-bold">삭제</button>
              </div>
            `).join('')}
            ${(state.archivedMemberNames || []).length ? `
              <details class="rounded-2xl bg-white p-3">
                <summary class="cursor-pointer text-[12px] font-bold text-[#64748B]">보관된 회원 (${state.archivedMemberNames.length}명) · 펼쳐서 복원</summary>
                <div class="space-y-2 mt-3">${state.archivedMemberNames.map(name => `
                  <div class="flex items-center justify-between gap-2 p-2 bg-[#F4F6F9] rounded-xl">
                    <span class="text-[12px] font-semibold text-[#475569]">${escapeHtml(name)}</span>
                    <button type="button" data-restore-member="${escapeHtml(name)}" class="c-restore-btn px-3 py-2 rounded-lg text-[11px] font-bold bg-[#EFF6FF] text-[#1D4ED8]">복원</button>
                  </div>`).join('')}</div>
              </details>` : ''}
          </section>
        </div>
      `;
    }

    function updateFabUI() {
      const menu = document.getElementById('fab-menu');
      const icon = document.getElementById('fab-icon');
      document.getElementById('fab-toggle')?.setAttribute?.('aria-expanded', String(Boolean(state.fabOpen)));
      if (state.fabOpen) { menu.classList.remove('hidden'); menu.classList.add('flex'); icon.style.transform = 'rotate(45deg)'; }
      else { menu.classList.add('hidden'); menu.classList.remove('flex'); icon.style.transform = 'rotate(0deg)'; }
    }

    let renderedScreenKey;
    function renderAll() {
      try {
        if(state.appMode==='member' && state.memberTab==='feedback' && !state.loading && !state.dayReadError) markFeedbackSeen();
        renderHeader();
        renderBottomNav();
        const main = document.getElementById('main-content');
        if (!main) throw new Error('main-content missing');
        const busy = state.appMode === 'member' ? state.loading : state.coachOverviewStatus === 'loading' && state.coachOverviewDate !== state.selectedDate;
        main.setAttribute?.('aria-busy', String(Boolean(busy)));
        const screenKey = state.appMode === 'member' ? 'member:' + state.memberTab : 'coach:' + state.coachTab;
        const previousHomeWeight=main.querySelector?.('#home-weight-quick');
        if (state.appMode === 'member' && !state.loading && state.dayReadError) {
          const { denied, cached, linkExpired } = state.dayReadError;
          main.innerHTML = `
            <section role="status" class="rounded-2xl bg-white p-5 space-y-3">
              <h2 class="text-base font-extrabold text-[#0F172A]">${linkExpired ? '회원 링크가 만료됐어요' : denied ? '회원 링크를 확인해 주세요' : '최신 기록을 불러오지 못했어요'}</h2>
              <p class="text-sm text-[#475569]">${denied ? '코치가 보내준 최신 회원 전용 링크로 다시 열어 주세요.'
                : cached ? '아래는 이 기기에 마지막으로 저장된 기록이에요. 최신 기록이 열리면 수정할 수 있어요.'
                : '선택한 날짜의 기록을 다시 불러올 수 있어요.'}</p>
              ${denied ? '' : '<button type="button" id="btn-member-day-retry" class="w-full py-2.5 rounded-xl hero-navy text-white font-bold">다시 불러오기</button>'}
            </section>
            ${cached ? `<div inert>${renderMemberView()}</div>` : ''}
          `;
        } else {
          main.innerHTML = state.appMode === 'member' ? renderMemberView() : renderCoachView();
          const freshHomeWeight=main.querySelector?.('#home-weight-quick');
          if(freshHomeWeight&&previousHomeWeight?.dataset?.scope===JSON.stringify([state.memberName,getTodayKST()]))freshHomeWeight.replaceWith(previousHomeWeight);
        }
        // Animate only navigation / first ready paint, not save, timer, or background updates.
        if (!busy && renderedScreenKey !== screenKey) {
          main.firstElementChild?.classList.add('fit-screen-enter');
          renderedScreenKey = screenKey;
        }
        if (busy) renderedScreenKey = undefined;
        updateFabUI();
        updateFloatingTimerUI();
        bindEvents();
        hydrateDirectImages();
        updateWorkoutSaveLabel();
      } catch (error) {
        console.error('[FIT-CONNECT] 화면 렌더링 오류', error);
        // Always show a recovery action instead of the white screen + FAB.
        const main = document.getElementById('main-content');
        if (main) {
          main.innerHTML = '<section class="bg-white rounded-2xl p-6 space-y-4 m-4">' +
            '<h2 class="text-lg font-extrabold text-[#0F172A]">화면을 불러오지 못했어요</h2>' +
            '<p class="text-sm leading-relaxed text-[#475569]">저장된 운동·식단 기록이 삭제된 것은 아니에요. 다시 불러오기를 눌러 주세요.</p>' +
            '<button type="button" id="fit-retry-render" class="w-full py-3 rounded-xl hero-navy text-white font-bold">다시 불러오기</button>' +
            '<p class="text-[11px] text-[#64748B]">문제가 계속된다면 코치에게 알려 주세요.</p></section>';
          document.getElementById('fit-retry-render')?.addEventListener('click', () => window.location.reload());
        }
      }
    }

    function bindEvents() {
      bindFitInstallControls();
      bindFitPushControls();
      void syncFitInstallStatus();

      document.getElementById('btn-member-day-retry')?.addEventListener('click', () => {
        state.loading = true;
        renderAll();
        void loadMemberDateData(state.selectedDate);
      });
      const quickWeight=document.getElementById('home-weight-quick');
      if(quickWeight?.dataset&&!quickWeight.dataset.scope&&state.appMode==='member'&&state.isLive&&!state.loading&&!state.dayReadError){
        const member=state.memberName,today=getTodayKST();
        quickWeight.dataset.scope=JSON.stringify([member,today]);
        import('/fit-weight.mjs?v=20261213-proportion').then(({renderQuickWeight})=>{
          if(!quickWeight.isConnected)return;
          const request=(action,payload)=>postRecords({action,member,date:today,...fitAssessmentAuth(false),...payload});
          const refresh=()=>{if(quickWeight.isConnected)void renderQuickWeight(quickWeight,request,today,()=>fitOpenWeight(member,false,today,refresh));};
          refresh();
        }).catch(()=>{if(quickWeight.isConnected)quickWeight.querySelector('[data-weight-status]').textContent='기록을 불러오지 못했어요.';});
      }
      const diaryWeight=document.getElementById('lesson-weight-value');
      if(diaryWeight&&state.appMode==='member'&&!state.dayReadError){
        const member=state.memberName,date=state.selectedDate;
        const refresh=()=>fitHydrateDiaryWeight(diaryWeight,member,date);
        void refresh();
        document.getElementById('lesson-weight-open')?.addEventListener('click',()=>fitOpenWeight(member,false,date,refresh));
      }
      document.getElementById('fit-open-weight')?.addEventListener('click',()=>fitOpenWeight(state.memberName));
      document.getElementById('fit-open-report')?.addEventListener('click',()=>fitAssessmentReport(state.memberName,false));
      const vBtn = document.getElementById('btn-verify');
      if (vBtn) {
        vBtn.addEventListener('click', () => {
          if (state.record.dailyCheckin.workout === 'done') {
            state.record.dailyCheckin.workout = 'rest';
            showToast('회복 상태로 변경했어요');
            renderAll();
            saveDailyCheckinLive({ ...state.record.dailyCheckin, workout: 'rest' });
          } else {
            openWorkoutVerifyModal();
          }
        });
      }

      const ounwanBtn = document.getElementById('btn-open-ounwan');
      if (ounwanBtn) ounwanBtn.addEventListener('click', openOunwanCardModal);
      const bodyOunwan = document.getElementById('btn-body-ounwan');
      if (bodyOunwan) bodyOunwan.addEventListener('click', openOunwanCardModal);

      const bvFat = document.getElementById('bv-fat-inp');
      const bvMus = document.getElementById('bv-mus-inp');
      const updateBodyValueUI = () => {
        const fk = Math.max(0, Number(bvFat?.value) || 0);
        const mk = Math.max(0, Number(bvMus?.value) || 0);
        state.bodyValue = { fatLostKg: fk, muscleGainedKg: mk };
        try { localStorage.setItem(`fit_bodyval_${state.memberName}`, JSON.stringify(state.bodyValue)); } catch {}
        const fv = Math.round(fk * 77);
        const mv = Math.round(mk * 150);
        const totEl = document.getElementById('bv-total-text');
        const subEl = document.getElementById('bv-sub-text');
        if (totEl) totEl.textContent = `총 +${(fv + mv).toLocaleString()}만원 벌었어요!`;
        if (subEl) subEl.textContent = `체지방 -${fk}kg (${fv.toLocaleString()}만원) · 골격근 +${mk}kg (${mv.toLocaleString()}만원)`;
      };
      if (bvFat) bvFat.addEventListener('input', updateBodyValueUI);
      if (bvMus) bvMus.addEventListener('input', updateBodyValueUI);
      const bvCopy = document.getElementById('btn-copy-bodyval');
      if (bvCopy) {
        bvCopy.addEventListener('click', () => {
          const fk = state.bodyValue.fatLostKg || 0;
          const mk = state.bodyValue.muscleGainedKg || 0;
          const tv = Math.round(fk * 77) + Math.round(mk * 150);
          copyTextSafe(`[FIT-CONNECT 몸 자산 리포트] ${state.memberName}님 · 체지방 -${fk}kg & 근육 +${mk}kg 달성 = 총 +${tv.toLocaleString()}만원 건강 자산 획득! 💰`);
          showToast('몸 자산 리포트 문구가 복사되었어요!');
        });
      }

      document.querySelectorAll('.fb-react-btn').forEach(b => {
        b.addEventListener('click', () => {
          const val = b.dataset.rval;
          state.feedbackReaction = state.feedbackReaction === val ? '' : val;
          try {
            localStorage.setItem(`fit_react_${state.memberName}_${state.selectedDate}`, state.feedbackReaction);
          } catch {}
          const reactId = 'react-' + state.selectedDate;
          const memos = Array.isArray(state.record.memos) ? state.record.memos.filter(m => m.id !== reactId) : [];
          if (state.feedbackReaction) {
            memos.push({ id: reactId, from: 'member', text: `[한마디 확인] ${state.feedbackReaction}`, time: nowTimeHHMM() });
            showToast(`코치님께 '${state.feedbackReaction}' 반응을 보냈어요`);
          } else {
            showToast('반응을 취소했어요');
          }
          state.record.memos = memos;
          renderAll();
          savePatchLive({ memos: state.record.memos });
        });
      });

      const prBtn = document.getElementById('btn-open-pr');
      if (prBtn && state.insights?.weekly?.improvements?.[0]) {
        prBtn.addEventListener('click', () => openPRShareModal(state.insights.weekly.improvements[0]));
      }
      document.querySelectorAll('.pr-item-btn').forEach(b => {
        b.addEventListener('click', () => {
          const it = state.insights?.weekly?.improvements?.[Number(b.dataset.pridx)];
          if (it) openPRShareModal(it);
        });
      });

      document.getElementById('home-unread-feedback')?.addEventListener('click',()=>{state.memberTab='feedback';markFeedbackSeen();renderAll();window.scrollTo({top:0,behavior:'smooth'});});
      for (const id of ['home-pt-diary', 'btn-home-mission', 'home-pt-schedule']) {
        document.getElementById(id)?.addEventListener('click', async () => {
          let diaryDate = id === 'home-pt-diary' ? document.getElementById(id)?.dataset.diaryDate : '';
          if (id === 'home-pt-diary' && !diaryDate && state.isLive) {
            const member = state.memberName, date = state.selectedDate, session = state.session;
            const auth = { member, date, session };
            try {
              const result = await postRecords({ ...auth, action: 'memberInsights' });
              diaryDate = result?.latestPt?.date || '';
              if (!diaryDate) {
                const history = await postRecords({ ...auth, action: 'workoutHistory', month: date.slice(0, 7) });
                const candidates = [...new Set([...(history.days || []), ...Object.values(history.previous || {}).map(r => r.date)])].filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse();
                for (const candidate of candidates.slice(0, 20)) {
                  const daily = unwrapDailyRecord(await postRecords({ ...auth, action: 'read', date: candidate }));
                  if (daily.routines?.some(r => r && r.routineType !== 'homework')) { diaryDate = candidate; break; }
                }
              }
            } catch { showToast('최근 수업 조회에 실패했어요. 날짜를 선택해 다시 확인해 주세요.'); }
            if (state.memberName !== member || state.selectedDate !== date || state.appMode !== 'member') return;
          }
          state.memberTab = 'lesson';
          state.lessonView = id==='home-pt-diary'||id==='home-pt-schedule'?'pt':'personal';
          if (diaryDate && diaryDate !== state.selectedDate) {
            const picker = document.getElementById('m-date-picker');
            if (picker) { picker.value = diaryDate; picker.dispatchEvent(new Event('change')); }
            else { state.selectedDate = diaryDate; state.weekDays = buildWeekDays(diaryDate); state.record = emptyDailyRecord(); state.loading = true; renderAll(); loadMemberDateData(diaryDate); }
          } else renderAll();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }

      const hgBtn = document.getElementById('btn-home-guide');
      if (hgBtn) hgBtn.addEventListener('click', () => openFormGuideModal(hgBtn.dataset.gtitle, hgBtn.dataset.gnote));

      document.querySelectorAll('.w-add-btn').forEach(b => {
        b.addEventListener('click', () => addWaterCup(Number(b.dataset.wml)));
      });
      const wMinus = document.getElementById('btn-water-minus');
      if (wMinus) wMinus.addEventListener('click', () => addWaterCup(-250));

      document.getElementById('cardio-form')?.addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget, input = form.querySelector('input'), button = form.querySelector('button');
        const status = document.getElementById('cardio-status');
        const minutes = Number(input.value);
        if (!input.value || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return;
        if (!state.isLive || state.dayReadError) { status.textContent = '회원 전용 링크에서 최신 기록을 불러와 주세요.'; return; }
        const member = state.memberName, date = state.selectedDate;
        button.disabled = input.disabled = true;
        status.textContent = '저장 중…';
        try {
          const result = await postRecords({ action: 'dailyCheckin', member, date, session: state.session, checkin: { cardioMinutes: minutes } });
          if (result.data?.dailyCheckin?.cardioMinutes !== minutes) throw Error('save_unconfirmed');
          if (state.memberName === member && state.selectedDate === date) state.record.dailyCheckin.cardioMinutes = minutes;
          if (status.isConnected) status.textContent = '저장 완료: ' + minutes + '분';
        } catch { if (status.isConnected) status.textContent = '저장 실패 · 다시 시도해 주세요.'; }
        finally { button.disabled = input.disabled = false; }
      });

      document.querySelectorAll('.chk-btn').forEach(b => {
        b.addEventListener('click', () => {
          state.record.dailyCheckin[b.dataset.grp] = b.dataset.val;
          showToast('오늘 상태가 저장되었어요');
          renderAll();
          saveDailyCheckinLive({ ...state.record.dailyCheckin });
        });
      });

      document.querySelectorAll('.meal-btn').forEach(b => b.addEventListener('click', () => openMealModal(b.dataset.mkey, b.dataset.mlabel)));
      // Always expose photo deletion on the member diet card, not only
      // inside the meal editor. Only the photographed meal can be deleted.
      document.querySelectorAll('.member-photo-delete-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const mealKey = btn.dataset.mealPhotoKey;
          const mealLabel = btn.dataset.mealPhotoLabel;
          if (!['breakfast','lunch','dinner','snack'].includes(mealKey) || !extractPhotoSrc(state.record.diet?.[mealKey])) return;
          if (!window.confirm(`${mealLabel} 사진만 삭제할까요? 식단 글과 칼로리는 남습니다.`)) return;
          btn.disabled = true;
          btn.textContent = '사진 삭제 중...';
          const targetMember = state.memberName;
          const targetDate = state.selectedDate;
          try {
            const auth = (state.appMode === 'coach' && state.trainerPassword)
              ? { password: state.trainerPassword }
              : (state.session ? { session: state.session } : { token: state.token });
            const res = await deleteMealPhoto(targetMember, targetDate, mealKey, auth);
            if (res?.status !== 'success') throw new Error(res?.code || '삭제 실패');
            if (targetMember === state.memberName && targetDate === state.selectedDate) {
              state.record.diet[mealKey] = { ...state.record.diet[mealKey], photos: [], photo: '' };
              if(state.record.mealReview)delete state.record.mealReview[mealKey];
              saveCachedMemberData(targetDate);
              renderAll();
            }
            showToast(`${mealLabel} 사진을 삭제했어요 ✓`);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '🗑 사진만 삭제하기';
            showToast('사진 삭제 실패: ' + (err?.message || '네트워크 오류'));
          }
        });
      });

      document.querySelectorAll('.meal-yesterday-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          openMealModal(btn.dataset.prevmealKey,btn.dataset.prevmealLabel);
          document.getElementById('meal-copy-yesterday')?.click();
        });
      });
      document.getElementById('workout-save-retry')?.addEventListener('click',retryWorkoutSave);
      document.querySelectorAll('.routine-set-toggle').forEach(b => {
        b.addEventListener('click', () => {
          const ri=Number(b.dataset.setRidx),si=Number(b.dataset.setIdx);
          const routine=state.record.routines?.[ri];
          if (routine?.routineType !== 'homework') return;
          const count=Math.max(1,Number(routine.sets)||routine.completedSets?.length||3);
          const sets=Array.from({length:count},(_,i)=>Boolean(routine.completedSets?.[i]));
          sets[si]=!sets[si];routine.completedSets=sets;
          const completed=sets[si];enqueueWorkoutSave(routine, [si]);renderAll();
          if(completed){const next=sets.findIndex((done,i)=>i>si&&!done);if(next>=0)document.querySelector(`[data-set-ridx="${ri}"][data-set-idx="${next}"]`)?.focus({preventScroll:true});}
          if(completed){
            state.timer.setsDone+=1;
            if(state.timer.autoStartOnCheck)startTimerCountdown(getConfiguredTimerSeconds());
          }
        });
      });
      document.querySelectorAll('.routine-toggle').forEach(b => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.ridx);
          const r = state.record.routines[idx];
          if (r?.routineType !== 'homework') return;
          const setsCount = Math.max(1, Number(r.sets) || (Array.isArray(r.completedSets) ? r.completedSets.length : 3));
          const currentlyDone = Array.isArray(r.completedSets) && r.completedSets.length >= setsCount && r.completedSets.slice(0,setsCount).every(Boolean);
          r.completedSets = Array(setsCount).fill(!currentlyDone);
          if (!currentlyDone) {
            state.timer.setsDone += 1;
            triggerConfetti();
            if (state.timer.autoStartOnCheck) startTimerCountdown(getConfiguredTimerSeconds());
          }
          enqueueWorkoutSave(r, r.completedSets.map((_, index) => index));
          renderAll();
        });
      });

      document.querySelectorAll('.routine-guide-btn').forEach(b => {
        b.addEventListener('click', () => {
          const routine = state.record.routines?.[Number(b.dataset.guideRidx)];
          const guides = routine?.routineType === 'homework' ? getHomeworkPtGuides(routine.name,state.selectedDate,state.insights) : [];
          void openFormGuideModal(b.dataset.gtitle, b.dataset.gnote, b.dataset.gvid, b.dataset.gvidid, b.dataset.gtitle, guides, Number(b.dataset.guidePt), routine?.note || '');
        });
      });

      document.querySelectorAll('[data-video-part], [data-video-more]').forEach(button => {
        button.addEventListener('click', () => {
          const view = state.memberVideoView;
          if (button.dataset.videoPart) {
            view.part = button.dataset.videoPart;
            view.videoLimit = view.part === 'recent' ? 3 : 10;
          } else {
            view.videoLimit += 10;
          }
          renderAll();
        });
      });

      document.querySelectorAll('.dv-play-btn').forEach(b => {
        b.addEventListener('click', () => openFormGuideModal(b.dataset.dvname, b.dataset.dvfb, '', b.dataset.dvid, b.dataset.dvexercise));
      });

      scheduleVideoWarm();

      document.querySelectorAll('.dv-del-btn').forEach(b => {
        b.addEventListener('click', async () => {
          const dvid = b.dataset.dvdelid;
          if (!dvid || !state.trainerPassword) return;
          showToast('영상을 삭제 중입니다...');
          try {
            const delRes = await postRecords({ action: 'directVideoDelete', id: dvid, member: state.memberName, date: state.selectedDate, password: state.trainerPassword });
            if (delRes?.status !== 'success') throw new Error(delRes?.code || '삭제 실패');
            videoPlayUrlCache.delete(dvid);
            memberVideoVersion++;
            state.directVideos = state.directVideos.filter(x => x.id !== dvid);
            renderAll();
            showToast('영상이 삭제되었습니다 ✓');
          } catch (err) {
            showToast('삭제 실패: ' + (err?.message || '오류'));
          }
        });
      });

      document.querySelectorAll('.lview-btn').forEach(b => {
        b.addEventListener('click', () => {
          state.lessonView = b.dataset.lview;
          renderAll();
        });
      });

      document.querySelectorAll('[data-exercise-record]').forEach(button => {
        button.addEventListener('click', () => openExerciseRecord(button.dataset.exerciseRecord));
      });
      document.getElementById('lesson-library-more')?.addEventListener('click', () => {
        state.lessonLibraryLimit += 15;
        renderAll();
      });

      document.querySelectorAll('.lib-del-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
          const exName = btn.dataset.libdel || '';
          const vidId = btn.dataset.libvidid || '';
          const lastDate = btn.dataset.libdate || '';
          const normKey = String(exName).trim().toLowerCase().replace(/\s+/g, '');
          if (!normKey) return;
          addHiddenExerciseKey(state.memberName, normKey);
          if (state.exerciseLibrary && state.exerciseLibrary[normKey]) {
            delete state.exerciseLibrary[normKey];
            try { localStorage.setItem(`fit_ex_lib_v2_${state.memberName}`, JSON.stringify(state.exerciseLibrary)); } catch {}
          }
          if (vidId && vidId.startsWith('direct:') && state.trainerPassword) {
            postRecords({ action: 'directVideoDelete', id: vidId, member: state.memberName, date: state.selectedDate, password: state.trainerPassword }).catch(() => {});
            videoPlayUrlCache.delete(vidId);
            memberVideoVersion++;
            state.directVideos = state.directVideos.filter(v => v.id !== vidId);
          }
          if (lastDate && state.trainerPassword && state.isLive) {
            try {
              const asDay = await postAppsScript({ action: 'read', member: state.memberName, date: lastDate, password: state.trainerPassword });
              const dayObj = unwrapDailyRecord(asDay);
              if (dayObj && Array.isArray(dayObj.routines)) {
                const nextRoutines = dayObj.routines.filter(r => String(r?.name || '').trim().toLowerCase().replace(/\s+/g, '') !== normKey);
                if (nextRoutines.length !== dayObj.routines.length) {
                  await postAppsScript({ member: state.memberName, date: lastDate, data: { routines: nextRoutines }, password: state.trainerPassword });
                }
              }
            } catch {}
          }
          renderAll();
          showToast(`'${exName}' 항목을 서버(${lastDate || '목록'})에서도 삭제했어요 ✓`);
        });
      });

      const libSearch = document.getElementById('lesson-lib-search');
      if (libSearch) {
        libSearch.addEventListener('input', e => {
          state.lessonSearch = e.target.value;
          state.lessonLibraryLimit = 15;
          renderAll();
          const n = document.getElementById('lesson-lib-search');
          if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
        });
      }

      const addR = document.getElementById('btn-add-routine');
      if (addR) addR.addEventListener('click', openAddRoutineModal);

      const timerLessonBtn = document.getElementById('btn-open-timer-lesson');
      if (timerLessonBtn) timerLessonBtn.addEventListener('click', openTimerModal);
      const plateLessonBtn = document.getElementById('btn-open-plate-lesson');
      if (plateLessonBtn) plateLessonBtn.addEventListener('click', openPlateCalcModal);

      const magBtn = document.getElementById('btn-open-magazine');
      if (magBtn) magBtn.addEventListener('click', () => openMagazineModal(getDailyMagazinePicks(state.selectedDate)[0]?.index || 0));
      bindMagazineButtons();

      const handleMemberVideoFile = async (f, upload = {}) => {
          if (videoUploadInFlight) return;
          if (!f) return;
          if (!state.isLive || !state.token) {
            showToast('라이브 회원 링크에서만 영상 업로드가 가능해요');
            return;
          }
          videoUploadInFlight = true;
          failedVideoUpload = null;
          clearTimeout(videoUploadStatusTimer);
          const member = state.memberName;
          upload.date ||= state.selectedDate;
          document.getElementById('video-upload-retry')?.classList.add('hidden');
          showToast('자세 영상을 업로드 중입니다... ⏳');
          setVideoUploadStatus('운동 영상 준비 중',0);
          try {
            upload.onStage = (label, percent) => setVideoUploadStatus(label, percent);
            const directId = await uploadDirectVideoFile(f, member, state.token, '회원 자세 체크 영상', (pct, loaded, total) => {
              setVideoUploadStatus('전송 중 · ' + videoSizeLabel(loaded) + ' / ' + videoSizeLabel(total), pct);
            }, upload);
            memberVideoVersion++;
            const seconds = ms => (ms / 1000).toFixed(1) + '초';
            const size = upload.file.size < f.size
              ? videoSizeLabel(f.size) + ' → ' + videoSizeLabel(upload.file.size)
              : videoSizeLabel(f.size);
            const phases = [
              upload.timing.prepare >= 200 ? '준비 ' + seconds(upload.timing.prepare) : '',
              Number.isFinite(upload.timing.transfer) ? '전송 ' + seconds(upload.timing.transfer) : '',
              Number.isFinite(upload.timing.finish) ? '등록 ' + seconds(upload.timing.finish) : ''
            ].filter(Boolean).join(' · ');
            const originalReason = {
              hdr: 'HDR 유지', browser: '이 브라우저에서 압축 미지원', codec: '이 영상의 압축 미지원',
              format: '영상 형식 확인 불가', savings: '압축 효율이 낮음', timeout: '압축 시간이 길어짐',
              verification: '압축 영상 검증 실패', error: '압축을 완료하지 못함'
            }[upload.timing.optimization];
            const detail = [phases, originalReason && '원본 전송 · ' + originalReason].filter(Boolean).join(' / ');
            setVideoUploadStatus('업로드 완료 · ' + size, 100, true, detail || '수업일지의 운동 영상에서 확인할 수 있어요.');
            videoUploadStatusTimer = setTimeout(() => setVideoUploadStatus('', 0, false), 15_000);
            if (state.appMode !== 'member' || state.memberName !== member) return;
            state.directVideos.unshift({ id: directId, name: f.name || '자세 영상', question: '회원 자세 체크 영상', feedback: '', createdAt: new Date().toISOString() });
            if (state.selectedDate !== upload.date) {
              renderAll();
              showToast('영상 업로드 완료! 수업일지의 운동 영상에서 확인할 수 있어요 ✓');
              return;
            }
            state.record.memos.push({
              id: Date.now() + '-vid',
              from: 'member',
              text: `📹 자세 영상을 올렸어요 (${f.name || '영상'})`,
              time: nowTimeHHMM(),
              videoId: directId
            });
            renderAll();
            showToast('영상 업로드 완료! 수업일지의 운동 영상에서 확인할 수 있어요 ✓');
            await savePatchLive({ memos: state.record.memos }, member, upload.date);
          } catch (err) {
            failedVideoUpload = { file: f, upload, member };
            setVideoUploadStatus('업로드 실패 · 다시 시도할 수 있어요',0,true);
            document.getElementById('video-upload-retry')?.classList.remove('hidden');
            showToast('영상 업로드 실패: ' + (err?.message || '다시 시도해 주세요'), 5000);
          } finally {
            videoUploadInFlight = false;
          }
      };
      ['member-vid-upload', 'member-vid-file'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', e => {
          const file = e.target.files?.[0];
          if (file && normalizeVideoMime(file).startsWith('video/')) handleMemberVideoFile(file);
          else if (file) showToast('MP4, MOV 또는 WebM 영상을 선택해 주세요.');
          e.target.value = '';
        });
      });
      document.getElementById('video-upload-retry').onclick = () => {
        if (failedVideoUpload?.member === state.memberName) {
          handleMemberVideoFile(failedVideoUpload.file, failedVideoUpload.upload);
        }
      };



      const memoForm = document.getElementById('memo-form');
      if (memoForm) {
        memoForm.addEventListener('submit', e => {
          e.preventDefault();
          const inp = document.getElementById('memo-inp');
          const txt = inp.value.trim();
          if (!txt) return;
          state.record.memos.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), from: 'member', text: txt, time: nowTimeHHMM() });
          inp.value = '';
          showToast('코치님께 메모를 전송했어요');
          renderAll();
          savePatchLive({ memos: state.record.memos });
        });
      }

      const goL = document.getElementById('go-lesson');
      if (goL) goL.addEventListener('click', () => { state.memberTab = 'lesson'; state.lessonView=(state.record.routines||[]).some(r=>r.routineType==='homework')?'personal':'pt'; renderAll(); });
      // Coach events
      document.getElementById('coach-automation-center')?.addEventListener('click', openCoachAutomation);
      document.getElementById('coach-journal-notices')?.addEventListener('click',openCoachJournalNoticeList);
      document.getElementById('coach-refresh-overview')?.addEventListener('click', refreshCoachOverview);
      document.getElementById('coach-quick-registration')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        const login = coachLoginVersion;
        const requireCoach = () => {
          if (state.appMode !== 'coach' || !state.isLive || !state.trainerPassword || coachLoginVersion !== login) {
            throw Object.assign(new Error('코치 로그인이 필요해요.'), { status: 403 });
          }
        };
        button.disabled = true;
        try {
          requireCoach();
          const { openCoachQuickRegistration, loadQuickWorkspace, persistQuickWorkspace } = await import('/fit-coach-quick-register.mjs?v=20261230-capture-faststart');
          requireCoach();
          if (coachQuickSession.busy) { showToast('빠른 기록을 처리하고 있어요. 완료 후 다시 열어 주세요.'); return; }
          const workspace=coachQuickSession;
          await loadQuickWorkspace(workspace);
          requireCoach();
          openCoachQuickRegistration({
            // Previous values are reference-only until the coach explicitly requests them.
            background:true,autoHistory:false,
            persist:()=>persistQuickWorkspace(workspace),
            selectedDate: state.selectedDate,
            sessionDraft: coachQuickSession,
            open: openModal,
            async exerciseHistory(member,date) {
              requireCoach();
              return postRecords({action:'memberInsights',member,date,password:state.trainerPassword});
            },
            async history(member,date) {
              requireCoach();
              return postRecords({action:'workoutHistory',member,date,month:date.slice(0,7),password:state.trainerPassword});
            },
            async members(date) {
              requireCoach();
              return postRecords({ action: 'listMembersFast', date, password: state.trainerPassword });
            },
            async read(member, date) {
              requireCoach();
              return readAppsDailyRecord({ member, date, password: state.trainerPassword });
            },
            async write(member, date, routines) {
              requireCoach();
              return writeAppsRecord({ data: { routines }, baselineRoutineIds: [] }, member, date, { password: state.trainerPassword });
            },
            async suggestExercise(image,choices,date) {
              requireCoach();
              return postRecords({action:'coachVisionSuggest',password:state.trainerPassword,date,image,choices,consent:true});
            },
            validVideo: normalizeVideoMime,
            preparationBudget: videoPreparationBudget,
            async prepare(file, signal, report, preserveQuality) {
              requireCoach();
              const timing = {};
              if (file.size > 6 * 1024 * 1024) void import('/fit-video-transfer.mjs?v=4').catch(() => {});
              const prepared = await prepareDirectVideo(file, report, timing, signal, preserveQuality);
              return { file: prepared, optimization: timing.optimization };
            },
            async upload(file, member, exercise, upload) {
              requireCoach();
              if (videoUploadInFlight) throw new Error('다른 영상 전송이 끝난 뒤 다시 시도해 주세요.');
              videoUploadInFlight = true;
              try {
                upload.displayName = exercise;
                return await uploadDirectVideoFile(file, member, '', exercise, (percentage, loaded, total) => {
                  const stage = total > 0 ? '영상 전송 중 · ' + videoSizeLabel(loaded) + ' / ' + videoSizeLabel(total) : '영상 전송 중';
                  upload.onStage(stage, percentage);
                }, upload);
              } finally {
                videoUploadInFlight = false;
              }
            },
            onQueueChange() {
              if(coachLoginVersion!==login)return;
              const label=document.getElementById('coach-quick-queue-status');
              if(label)label.textContent=workspace.pending?(workspace.pending.running?'영상 전송 중':'이어서 등록'):'열기';
            },
            onSaved(date,lesson) {
              if(lesson&&coachCanShareNotice(login))queueCoachJournalNotices(lesson.member,date,['pt']);
              if (date === state.selectedDate && state.appMode === 'coach' && coachLoginVersion === login) {
                void refreshCoachOverview();
              }
            }
          });
        } catch (error) {
          showToast(error?.status === 403 ? '코치 로그인이 필요해요.' : (error?.message || '빠른 등록 화면을 열지 못했어요. 다시 시도해 주세요.'));
        } finally {
          button.disabled = false;
        }
      });
      document.querySelectorAll('.c-filter-btn').forEach(b => {
        b.addEventListener('click', () => {
          state.coachFilter = b.dataset.cfilter;
          renderAll();
        });
      });

      document.getElementById('coach-diet-queue')?.addEventListener('click', () => {
        const first = state.trainerOverview.find(m=>m.pendingDiet);
        if(first) openCoachDetailSheet(first.name,state.selectedDate,'diet');
      });
      document.querySelectorAll('.c-detail-btn').forEach(b => {
        b.addEventListener('click', () => {const member=state.trainerOverview.find(m=>m.name===b.dataset.cname);openCoachDetailSheet(b.dataset.cname,state.selectedDate,member?.pendingDiet?'diet':member?.pendingWorkout?'workout':Number(member?.directPendingVideos||0)>0?'exercise':'');});
      });

      document.querySelectorAll('.c-archive-btn').forEach(btn => {
        btn.addEventListener('click', () => archiveCoachMember(btn.dataset.archiveMember, btn));
      });
      document.querySelectorAll('.c-restore-btn').forEach(btn => {
        btn.addEventListener('click', () => restoreCoachMember(btn.dataset.restoreMember, btn));
      });

      const addMemberBtn = document.getElementById('btn-add-member');
      if (addMemberBtn) addMemberBtn.addEventListener('click', openAddMemberModal);

      const coachColBtn = document.getElementById('btn-coach-tab-col');
      if (coachColBtn) coachColBtn.addEventListener('click', openColumnWriteModal);

      const csInp = document.getElementById('coach-search-inp');
      if (csInp) {
        csInp.addEventListener('input', e => {
          state.coachSearch = e.target.value.trim();
          document.querySelectorAll('[data-coach-search-name]').forEach(row => {
            row.style.display = row.dataset.coachSearchName.includes(state.coachSearch) ? '' : 'none';
          });
        });
      }
    }

    // Floating Timer Bar Listeners
    document.getElementById('ft-minus').addEventListener('click', () => {
      state.timer.remaining = Math.max(5, state.timer.remaining - 10);
      updateFloatingTimerUI();
    });
    document.getElementById('ft-plus').addEventListener('click', () => {
      state.timer.remaining += 10;
      updateFloatingTimerUI();
    });
    document.getElementById('ft-toggle').addEventListener('click', () => {
      state.timer.running = !state.timer.running;
      if (state.timer.running) runTimerTick();
      updateFloatingTimerUI();
    });
    document.getElementById('ft-open').addEventListener('click', openTimerModal);
    document.getElementById('ft-stop').addEventListener('click', stopTimer);

    // FAB Listeners
    document.getElementById('fab-toggle').addEventListener('click', () => { state.fabOpen = !state.fabOpen; updateFabUI(); });
    document.getElementById('fab-timer').addEventListener('click', () => { state.fabOpen = false; updateFabUI(); openTimerModal(); });
    document.getElementById('fab-plate').addEventListener('click', () => { state.fabOpen = false; updateFabUI(); openPlateCalcModal(); });
    document.getElementById('fab-ounwan').addEventListener('click', () => { state.fabOpen = false; updateFabUI(); openOunwanCardModal(); });
    document.getElementById('fab-diet').addEventListener('click', () => { state.fabOpen = false; updateFabUI(); openMealModal('lunch', '점심'); });
    document.getElementById('fab-water').addEventListener('click', () => { state.fabOpen = false; addWaterCup(250); });
    document.getElementById('fab-memo').addEventListener('click', () => { state.fabOpen = false; state.memberTab = 'feedback'; renderAll(); });

    // The live PT draft is a workspace, not a dismissible bottom sheet.
    document.getElementById('modal-close').addEventListener('click', () => {
      if (document.getElementById('coach-quick-form') && coachQuickSession.busy) {
        showToast('운동 일지 처리 중이에요. 완료 후 닫아 주세요.');
        return;
      }
      closeModal();
    });
    document.getElementById('modal-backdrop').addEventListener('click', e => {
      if (e.target !== e.currentTarget) return;
      if (e.currentTarget.querySelector('#coach-quick-form')) return;
      closeModal();
    });

    initLiveMemberData();
