import { loadData } from './firebase.js';
import { db, auth, loadAuthData } from './firebase-sdk.js';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { ref, set, remove } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

let currId;
let fpInstance = null;
let isAfterLoaded = false;

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatCommentHtml(raw) {
    const normalized = String(raw ?? '').replace(/<br\s*\/?>/gi, '\n');
    return escapeHtml(normalized).replace(/\r?\n/g, '<br>');
}

function stripPkScore(val) {
    return String(val ?? '').replace(/<span[^>]*>.*?<\/span>/gi, '').trim();
}

beforeLoading();

async function initPage() {
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            console.log(user.displayName);
            
            $('#btnLogin, #txtLogin').hide();
            $('#btnLogout').show();

            $('#matchlogSelect, #addLogBtn, #matchlogBtn, #matchNum, #matchlogList').show();
            $('#matchStatList').hide();
            $('#matchNum').css('display', 'flex');

            try {
                const [dataA, matchlog] = await Promise.all([
                    loadData('dataA'),
                    loadAuthData(`matchlog/${user.uid}`) 
                ]);

                render(dataA || {}, matchlog || {}, user.uid); 

            } catch (error) {
                console.error('데이터 불러오기 실패:', error);
                window.showLoadError?.('데이터를 불러오지 못했습니다.');
            }
        } else {
            console.log("로그인이 필요합니다.");
            
            $('#btnLogin, #txtLogin').css('display', 'block');
            $('#btnLogout').css('display', 'none');

            $('#matchlogSelect, #addLogBtn, #matchlogBtn, #matchNum, #matchlogList, #matchStatList').css('display', 'none');
        }

        if (!isAfterLoaded) {
            isAfterLoaded = true;
            afterLoading();
        }
    });
}

// 로그인
$('#btnLogin').click(async function() {
    const provider = new GoogleAuthProvider();
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        console.error("로그인 실패:", error);
    }
});

// 로그아웃
$('#btnLogout').click(async function() {
    if (confirm("로그아웃하시겠습니까?")) {
        try {
            await signOut(auth);
        } catch (error) {
            console.error("로그아웃 실패:", error);
        }
    }
});

initPage();

function render(data, matchlog, uid) {
    let year = 0;

    // 버튼 기능
    $('#matchlogSelect').empty().append(`<option value='0'>전체</option>`);
    for (let i = new Date().getFullYear(); i >= 2015; i--) {
        $('#matchlogSelect').append(`<option value='${i}'>${i}</option>`);
    }

    $(`#matchlogSelect option[value='0']`).prop('selected', true);

    $('#matchlogSelect').off('change').on('change', function() {
        $(this).blur();

        year = $(this).val();
        getList(data, matchlog, year);
    });

    getList(data, matchlog, 0);

    // 일정 클릭하면 기록 띄우기
    $(document).off('click', '#matchlogList > div').on('click', '#matchlogList > div', function() {
        $('#log, #logBg').hide().fadeIn(300);
        $('body').css('overflow', 'hidden');

        let matchId = $(this).attr('id');
        getLog(data, matchlog, matchId);
    });

    $('#logBg').off('click').on('click', function() {
        $('#log, #logBg').fadeOut(300);
        $('body').css('overflow', 'auto');
    });

    // 기록 추가
    $('#addLogBtn').off('click').on('click', function() {
        $('#addLog, #addLogBg').hide().fadeIn(300);
        $('body').css('overflow', 'hidden');

        addLog(data, matchlog, uid);
    });

    $('#addLogBg').off('click').on('click', function() {
        $('#addLog, #addLogBg').fadeOut(300);
        $('body').css('overflow', 'auto');
    });

    // 버튼 클릭 이벤트
    $('#matchlogBtn > button:nth-of-type(1)').off('click').on('click', function () {
        $('#matchlogBtn > button:nth-of-type(1)').css({ 'background': '#000060c0', 'color': '#faf6f5' });
        $('#matchlogBtn > button:nth-of-type(2)').css({ 'background': '#faf6f540', 'color': '#05090a' });

        $('#matchlogList').show();
        $('#matchStatList').hide();
    });

    $('#matchlogBtn > button:nth-of-type(2)').off('click').on('click', function () {
        $('#matchlogBtn > button:nth-of-type(1)').css({ 'background': '#faf6f540', 'color': '#05090a' });
        $('#matchlogBtn > button:nth-of-type(2)').css({ 'background': '#000060c0', 'color': '#faf6f5' });

        $('#matchlogList').hide();
        $('#matchStatList').show();
        
        $('.gauge-text > span').text(0);
        $('.meter').css({ 'transition': 'none', 'stroke-dasharray': '0 283' });

        const now = new Date();
        const todayStr = now.getFullYear() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0') +
            '0';

        const keys = Object.keys(data).filter(key => {
            const m = data[key];
            return key <= todayStr
                && (year == 0 || key.substring(0, 4) == year)
                && m?.homeScore !== undefined && m.homeScore !== ''
                && m?.awayScore !== undefined && m.awayScore !== '';
        });

        const { w, d, l } = window.currentStats || { w: 0, d: 0, l: 0 };

        setTimeout(() => {
            setGauge(keys.length, w, d, l, year); 
        }, 50);
    });

    // 창 닫기 버튼
    $('#log > div > button:nth-of-type(1)').off('click').on('click', function() {
        $('#log, #logBg').fadeOut(300);
        
        $('body').css('overflow', 'auto');
    });

    // 수정 버튼
    $('#log > div > button:nth-of-type(2)').off('click').on('click', function() {
        if (!currId) return;

        const y = currId.substring(0, 4);
        const m = currId.substring(4, 6);
        const d = currId.substring(6, 8);
        const dateStr = `${y}-${m}-${d}`;

        $('#log, #logBg').fadeOut(300);
        $('#addLog, #addLogBg').hide().fadeIn(300);

        addLog(data, matchlog, uid, dateStr);
    });

    // 삭제 버튼
    $('#log > div > button:nth-of-type(3)').off('click').on('click', function() {
        if (!currId) return;

        if (!confirm('정말 삭제하시겠습니까?')) {
            return;
        }

        remove(ref(db, `matchlog/${uid}/${currId}`))
            .then(() => {
                alert('기록이 삭제되었습니다.');

                delete matchlog[currId];

                $('#log, #logBg').fadeOut(300);
                $('body').css('overflow', 'auto');
                
                const currentYear = $('#matchlogSelect').val() || 0;
                getList(data, matchlog, currentYear);
            })
            .catch((error) => {
                console.error("삭제 실패:", error);
                alert('삭제 중 오류가 발생했습니다.');
            });
    });

    // 저장 버튼(임시)
    $('#log > div > button:nth-of-type(4)').off('click').on('click', function() {
        alert('저장 기능은 현재 준비 중입니다. 조금만 기다려 주세요.');
    });

    $('#matchlogBtn > button:nth-of-type(1)').trigger('click');
}

function getList(data, matchlog, year) {
    let w = 0, d = 0, l = 0, gsAll = 0, gcAll = 0, gsAttend = 0, gcAttend = 0;
    let monthAll = {};
    let oppAll = {};
    let stadiumAll = {};
    let monthAttend = {};
    let oppAttend = {};
    let stadiumAttend = {};

    for (let i = 1; i <= 12; i++) {
        monthAll[i] = 0;
        monthAttend[i] = 0;
    }

    const now = new Date();
    const todayStr = now.getFullYear() +
        String(now.getMonth() + 1).padStart(2, '0') +
        String(now.getDate()).padStart(2, '0') +
        '0';

    const keys = Object.keys(data).filter(key => {
        const m = data[key];
        return key <= todayStr
            && (year == 0 || key.substring(0, 4) == year)
            && m?.homeScore !== undefined && m.homeScore !== ''
            && m?.awayScore !== undefined && m.awayScore !== '';
    }).sort();
    const matchKeys = (year == 0) ? Object.keys(matchlog) : Object.keys(matchlog).filter(y => y.substring(0, 4) == year);
    $('#matchlogList').empty();

    // 데이터 집계
    for (let i = 0; i < keys.length; i++) {
        const matchId = keys[i];

        if (!data[matchId]) {
            console.warn(`${matchId}에 해당하는 경기 정보가 dataA에 없습니다.`);
            continue;
        }

        const matchData = data[matchId];
        const homeScore = parseInt(stripPkScore(matchData['homeScore']), 10) || 0;
        const awayScore = parseInt(stripPkScore(matchData['awayScore']), 10) || 0;
        const isHome = (matchData['home'][1] == 'seouleland') ? 1 : 0;
        const opp = isHome ? matchData['away'][0] : matchData['home'][0];

        const matchYear = parseInt(matchId.substring(0, 4), 10);
        const month = parseInt(matchId.substring(4, 6), 10);
        const date = parseInt(matchId.substring(6, 8), 10);
        const day = "일월화수목금토"[new Date(matchYear, month - 1, date).getDay()];
        
        let st = matchData['stadium'] || '';
        if (st == '강릉종합운동장') st = '강릉하이원아레나';

        monthAll[month]++;
        oppAll[opp] = (oppAll[opp] || 0) + 1;
        if (st != '') stadiumAll[st] = (stadiumAll[st] || 0) + 1;

        if (isHome) {
            gsAll += homeScore;
            gcAll += awayScore;
        } else {
            gsAll += awayScore;
            gcAll += homeScore;
        }

        if (matchlog[matchId]) {
            if (isHome) {
                if (homeScore > awayScore) w++;
                else if (homeScore < awayScore) l++;
            } else {
                if (homeScore < awayScore) w++;
                else if (homeScore > awayScore) l++;
            }
            if (homeScore == awayScore) d++;

            if (isHome) {
                gsAttend += homeScore;
                gcAttend += awayScore;
            } else {
                gsAttend += awayScore;
                gcAttend += homeScore;
            }

            monthAttend[month]++;
            oppAttend[opp] = (oppAttend[opp] || 0) + 1;
            if (st != '') stadiumAttend[st] = (stadiumAttend[st] || 0) + 1;

            $(`#matchlogList`).prepend(`
                <div id = '${matchId}' class='fixtures_' glass='true'>
                    <div>
                        <img src = './files/${matchData['comp'][1]}_s.png'>
                        <p transl='y'>${matchData['comp'][0]} ${matchData['round']}</p>
                    </div>
                    <div>
                        <div>
                            <div>
                                <img src = './files/${matchData['home'][1]}_s.png'>
                            </div>
                            <p transl='y'>${matchData['home'][0]}</p>
                        </div>
                        <div>
                            <p>${homeScore} : ${awayScore}</p>
                            <p glass='true'>${month}.${date}.(${day}) ${matchData['time'] ? ' ' + matchData['time'] : ''}</p>
                        </div>
                        <div>
                            <div>
                                <img src = './files/${matchData['away'][1]}_s.png'>
                            </div>
                            <p transl='y'>${matchData['away'][0]}</p>
                        </div>
                    </div>
                </div>
            `);

            if ((isHome && (homeScore > awayScore)) || (!(isHome) && (homeScore < awayScore))) {
                $(`.fixtures_:nth-of-type(1) > div:nth-of-type(2) > div:nth-of-type(2) > p:nth-of-type(2)`).css({ 'color': '#faf6f5', 'background': '#374df5c0', 'border': '1px solid #374df5c0' });
            } else if ((!(isHome) && (homeScore > awayScore)) || (isHome && (homeScore < awayScore))) {
                $(`.fixtures_:nth-of-type(1) > div:nth-of-type(2) > div:nth-of-type(2) > p:nth-of-type(2)`).css({ 'color': '#faf6f5', 'background': '#e0000060', 'border': '1px solid #e0000060' });
            } else {
                $(`.fixtures_:nth-of-type(1) > div:nth-of-type(2) > div:nth-of-type(2) > p:nth-of-type(2)`).css({ 'color': '#faf6f5', 'background': '#05090a40', 'border': '1px solid #05090a40' });
            }
        }
    }

    if (matchKeys.length == 0) $('#matchlogList').append('<p>직관 기록이 없어요.</p>');

    // 직관 횟수 표시
    $('#matchNum > div:nth-of-type(1) > p:nth-of-type(1)').text(`총 ${matchKeys.length}경기`);
    $('#matchNum > div:nth-of-type(1) > p:nth-of-type(2)').text(`${w}승 ${d}무 ${l}패`);

    // 승률 표시
    const rate = (w + d + l == 0) ? '' : (w / (w + d + l) * 100).toFixed(0);
    if (rate != '') $('#matchNum > p').html(rate + '<span>%</span>');
    else $('#matchNum > p').html('-&nbsp;&nbsp;');

    window.currentStats = { w, d, l };
    setGauge(keys.length, w, d, l, year);

    // 득실점 비교
    const defaultWidth = ($(window).width() < 768) ? 80 : 25;
    const attendGoalsTotal = gsAttend + gcAttend;
    const nonAttendGs = gsAll - gsAttend;
    const nonAttendGc = gcAll - gcAttend;
    const nonAttendGoalsTotal = nonAttendGs + nonAttendGc;

    $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(1) > div > p:nth-of-type(1)').text(`${gsAttend}득점`).css('width', attendGoalsTotal > 0 ? `max(0px, calc(${defaultWidth}vw * ${gsAttend / attendGoalsTotal} - 16px))` : '0px').css('padding', '8px 0 8px 16px');
    $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(1) > div > p:nth-of-type(2)').text(`${gcAttend}실점`).css('width', attendGoalsTotal > 0 ? `max(0px, calc(${defaultWidth}vw * ${gcAttend / attendGoalsTotal} - 16px))` : '0px').css('padding', '8px 16px 8px 0');
    
    $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(2) > div > p:nth-of-type(1)').text(`${nonAttendGs}득점`).css('width', nonAttendGoalsTotal > 0 ? `max(0px, calc(${defaultWidth}vw * ${nonAttendGs / nonAttendGoalsTotal} - 16px))` : '0px').css('padding', '8px 0 8px 16px');
    $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(2) > div > p:nth-of-type(2)').text(`${nonAttendGc}실점`).css('width', nonAttendGoalsTotal > 0 ? `max(0px, calc(${defaultWidth}vw * ${nonAttendGc / nonAttendGoalsTotal} - 16px))` : '0px').css('padding', '8px 16px 8px 0');

    if (gsAttend == 0 && gcAttend == 0 && gsAttend == gsAll && gcAttend == gcAll) $('#matchStatList > div:nth-of-type(3)').css('display', 'none');
    else $('#matchStatList > div:nth-of-type(3)').css('display', 'flex');

    if (gsAttend == 0 && gcAttend == 0) $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(1)').css('display', 'none');
    else $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(1)').css('display', 'block');
    
    if (gsAttend == 0) $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(1) > div > p:nth-of-type(1)').css({ 'width': 0, 'padding': '0' });
    else if (gcAttend == 0) $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(1) > div > p:nth-of-type(2)').css({ 'width': 0, 'padding': '0' });
    
    if (gsAttend == gsAll && gcAttend == gcAll) $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(2)').css('display', 'none');
    else $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(2)').css('display', 'block');

    if (gsAttend == gsAll) $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(2) > div > p:nth-of-type(1)').css({ 'width': 0, 'padding': '0' });
    else if (gcAttend == gcAll) $('#matchStatList > div:nth-of-type(3) > div:nth-of-type(2) > div > p:nth-of-type(2)').css({ 'width': 0, 'padding': '0' });

    // 가장 많이 만난 상대
    let oppBucket = [];

    for (const team in oppAttend) {
        let cnt = oppAttend[team];

        if (!oppBucket[cnt]) oppBucket[cnt] = [];

        oppBucket[cnt].push(team);
    }

    if (oppBucket.length > 0) {
        $('#matchStatList > div:nth-of-type(4)').css('display', 'flex');

        if (oppBucket[oppBucket.length - 1].length == 1) {
            $('#matchStatList > div:nth-of-type(4) > div:nth-of-type(1) > p:nth-of-type(1)').text(oppBucket[oppBucket.length - 1]);
            $('#matchStatList > div:nth-of-type(4) > div:nth-of-type(1) > p:nth-of-type(2)').text(`${oppBucket.length - 1}회`);
        } else {
            $('#matchStatList > div:nth-of-type(4) > div:nth-of-type(1) > p:nth-of-type(1)').html(oppBucket[oppBucket.length - 1].join('<br>'));
            $('#matchStatList > div:nth-of-type(4) > div:nth-of-type(1) > p:nth-of-type(2)').text(`${oppBucket.length - 1}회`);
        }

        $('#matchStatList > div:nth-of-type(4) > div:nth-of-type(2) > p > span').text(`${w + d + l}경기 중 ${((oppBucket.length - 1) / (w + d + l) * 100).toFixed(1)}%`);
    } else {
        $('#matchStatList > div:nth-of-type(4)').css('display', 'none');
    }

    // 가장 많이 간 경기장
    const excl = ['목동주경기장', '레울파크'];
    let stadiumBucket = [];

    for (const stadium in stadiumAttend) {
        if (excl.includes(stadium)) continue;

        let cnt = stadiumAttend[stadium];

        if (!stadiumBucket[cnt]) stadiumBucket[cnt] = [];

        let stadiumName = stadium;
        if (stadium == '강릉하이원아레나' && !(year == 0 || year >= 2025)) stadiumName = '강릉종합운동장';

        stadiumBucket[cnt].push(stadiumName);
    }

    if (stadiumBucket.length > 0) {
        $('#matchStatList > div:nth-of-type(5)').css('display', 'flex');

        if (stadiumBucket[stadiumBucket.length - 1].length == 1) {
            $('#matchStatList > div:nth-of-type(5) > div:nth-of-type(1) > p:nth-of-type(1)').text(stadiumBucket[stadiumBucket.length - 1]);
            $('#matchStatList > div:nth-of-type(5) > div:nth-of-type(1) > p:nth-of-type(2)').text(`${stadiumBucket.length - 1}회`);
        } else {
            $('#matchStatList > div:nth-of-type(5) > div:nth-of-type(1) > p:nth-of-type(1)').html(stadiumBucket[stadiumBucket.length - 1].join('<br>'));
            $('#matchStatList > div:nth-of-type(5) > div:nth-of-type(1) > p:nth-of-type(2)').text(`${stadiumBucket.length - 1}회`);
        }

        $('#matchStatList > div:nth-of-type(5) > div:nth-of-type(2) > p > span').html(`홈 경기장(${(stadiumAttend['목동주경기장'] || 0) + (stadiumAttend['레울파크'] || 0)}회) 제외,<br>${w + d + l}경기 중 ${((stadiumBucket.length - 1) / (w + d + l) * 100).toFixed(1)}%`);
    } else {
        $('#matchStatList > div:nth-of-type(5)').css('display', 'none');
    }

    // 월별 직관 횟수
    const maxAll = Math.max(...Object.values(monthAll));

    for (let i = 1; i <= 12; i++) {
        const allRatio = maxAll > 0 ? (monthAll[i] / maxAll) : 0;
        const diffRatio = maxAll > 0 ? ((monthAll[i] - monthAttend[i]) / maxAll) : 0;
        const attendRatio = maxAll > 0 ? (monthAttend[i] / maxAll) : 0;

        $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i})`).css('height', `calc(180px * ${allRatio} + 56px)`);
        $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i}) > p:nth-of-type(1)`).text(`${monthAll[i]}`).css('height', `calc(180px * ${diffRatio})`);
        $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i}) > p:nth-of-type(2)`).text(`${monthAttend[i]}`).css('height', `calc(180px * ${attendRatio})`);

        if (monthAll[i] == monthAttend[i]) $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i}) > p:nth-of-type(1)`).css('display', 'none');
        else $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i}) > p:nth-of-type(1)`).css('display', 'block');

        if (monthAll[i] == 0) {
            $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i})`).css('display', 'none');
        } else {
            $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i})`).css('display', 'flex');

            if (monthAttend[i] == 0) {
                $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i}) > p:nth-of-type(2)`).css('display', 'none');
            } else {
                $(`#matchStatList > div:nth-of-type(6) > div > div:nth-of-type(${i}) > p:nth-of-type(2)`).css('display', 'block');
            }
        }    
    }

    if (maxAll == 0) $('#matchStatList > div:nth-of-type(6)').css('display', 'none');
    else $('#matchStatList > div:nth-of-type(6)').css('display', 'flex');
}

function getLog(data, matchlog, matchId) {
    currId = matchId;
    if (!matchlog?.[matchId] || !data?.[matchId]) return;

    const comment = matchlog[matchId]['comment'];
    const safeComment = formatCommentHtml(comment);
    const style = matchlog[matchId]['style'];
    const rawSeat = Array.isArray(matchlog[matchId]['seat']) ? matchlog[matchId]['seat'] : [];
    const seat = [rawSeat[0] || '', rawSeat[1] || '', rawSeat[2] || ''];

    const matchData = data[matchId];
    const home = matchData['home'];
    const homeScore = matchData['homeScore'];
    const away = matchData['away'];
    const awayScore = matchData['awayScore'];
    const comp = matchData['comp'];
    const round = matchData['round'];
    const stadium = matchData['stadium'];
    const y = matchId.substring(0, 4);
    const m = matchId.substring(4, 6);
    const d = matchId.substring(6, 8);
    const dayName = new Intl.DateTimeFormat('ko-KR', { weekday: 'short' }).format(new Date(Number(y), Number(m) - 1, Number(d)));
    const t = (matchData['time'] != undefined) ? matchData['time'] : '';

    $('#log > svg').css('display', 'none');

    if (style == 1) {
        $('#log > svg').remove();
        $('#log > img').attr('src', './files/티켓 1.svg');
        $('#log').append('<svg id="style1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 220"><foreignObject x="10" y="80" width="80" height="100"> <div xmlns="http://www.w3.org/1999/xhtml" id="ticketText"></div></foreignObject> <g id="stamp"> <path class="cls-3" d="M44.49,151.35l-.09.07s.08,0,.11.03c.03.03.13.71.15.82.2,1.24.35,2.49.52,3.74.03.22.21.67.16.87-.02.08.02.09-.1.08l-.07-.2-.03.24.16.04c.07.65-.04,1.27-.12,1.9-.02.16-.08.41-.08.46-.04.34-.02.69-.11,1.09-.02.1-.21.67-.27.67l-.39-.12c-.03-.5,0-1-.13-1.49l.1-.03-.06-.13-.09.11c-.11-.2-.05-.36-.05-.54,0-.02-.08-.01-.1-.05-.29-.87-.5-2.03-.67-2.94-.05-.28.17-.24,0-.39l-1.39.67c-.18.1-.7,0-.83.05-.07.03-.33.27-.44.29l-.03-.1h-.1c.02.17-.34.21-.47.24-.98.29-2.92.83-3.69,1.51-.11.09-.1.24-.28.29-.16.05-.75-.2-.88-.32-.04-.04-.37-.49-.39-.54-.1-.2-.13-.42-.21-.63,0-.31.22-.54.29-.78.13-.45.12-1.77-.23-2.11-.11-.11-.26-.12-.28-.14-.03-.03-.01-.13-.02-.14,0,0-.09.06-.2.05-.26-.03-.68-.3-.61-.62.02-.08.12-.1.16-.16.04-.07.04-.16.1-.22.22-.22.87-.31,1.19-.36.79-.12,2.18-.41,2.87-.84.3-.18.1-.16.08-.29-.01-.06.06-.17.05-.26,0-.11-.1-.25-.1-.36,0-.07.08-.16.06-.18,0,0-.07.01-.09-.02-.1-.21.02-.54-.16-.74-.06-.01-.59.06-.67.09-.09.03-.49.25-.62.33-.26.14-.55.41-.81.5-.58.21-1.89-.2-2.34-.63-.48-.45-.01-.61.4-.7,1.29-.29,2.68-.28,3.88-1.02.14-.08.13-.21.32-.25.21-.05.48-.05.68.03.06.03.07.09.11.11.28.14,1.07.38,1.18.66.18.48-.01.51-.14.86-.14.37-.01.86-.29,1.09l.11.04c0,.16-.11.45-.09.59.01.15.21.14.31.22.13.1.38.43.4.59.07.57-.73.68-1.13.79-.15.04-.41.08-.62.14-.68.19-1.35.41-2.03.57.13.19.04.43.07.58s.29.51.04.63c.22.24.1.64.18.94.09-.06.15.03.25,0,.12-.02.23-.13.33-.15,1.14-.31,2.28-.63,3.43-.94.62-.17,1.4-.4,2.01-.65.04-.01.17-.28.37-.24-.05-.38-.09-.77-.15-1.15-.15-.92-.38-1.88-.49-2.82-.02-.18-.21-.48,0-.57-.11-.1-.29-.5-.1-.56-.08-.08-.23-.73-.2-.82s.18-.07.11-.24l-.14.12c-.02-.26-.04-.53-.14-.77-.17-.41-1.19-1.13-1.58-1.38-.15-.1-.33-.08-.42-.29l.09-.04c-.2-.54.65-.55,1.01-.55.41,0,1.02.19,1.45.28.37.08,1.1.4,1.23.78l.19,1.77c.33.78.31,1.75.46,2.57.04.21.17.43.2.67,0,.07-.08.16-.02.27ZM42.93,146.1l-.26-.03.14.14.11-.11ZM42.68,146.18l-.29.1c.13.07.19.11.23.26l.25-.02-.18-.35ZM42.43,146.82h-.07c-.08.08-.13.16-.1.28.11.04.22-.24.18-.28ZM35.08,149.39h-.15s.14.16.14.16v-.16ZM36.16,149.51s.06.15.09.15c.14-.01-.02-.23-.09-.15ZM42.62,148.98v.26s.08,0,.08,0v-.26s-.08,0-.08,0ZM43.22,149.45l-.04.2.1.02.04-.2-.1-.02ZM44.08,150.57l.09-.09-.09-.12v.21ZM38.65,151.31l-.14-.19-.11.19h.25ZM43.75,150.86l-.15-.08-.13.31.23-.03.04-.1c-.11-.08-.13-.1.01-.11ZM38.81,152.59c.05-.06-.12-.2-.16-.14s.12.2.16.14ZM43.39,152.55s.06.15.09.15c.14-.01-.02-.23-.09-.15ZM35.5,153.72l-.22-.19-.04.16.26.03ZM44.18,152.9l-.3.1c.09.13.19.08.31.1l-.02-.21ZM43.53,153.06l-.3.03v.05c.13,0,.27.09.3-.08ZM44.22,153.41c.16-.08.08-.22-.07-.2l.07.2ZM42.78,154.94c.09-.03.09-.16.16-.22.13-.13.42-.07.41-.29-.21.08-.4.17-.58.26l.02.25ZM41.9,155.38l-.17-.24.04.15-.2.07v.21s.2-.02.2-.02l-.11-.14.25-.02ZM39.75,155.78l-.2.07v.05s.21-.02.21-.02v-.1ZM41.52,155.63l-.14.09.12.22c-.16-.02-.27.04-.34.19.25.05.26-.18.49-.2l-.11-.04.09-.19-.12.04.02-.11ZM36.17,156.21c-.1-.02-.16-.02-.25.02v.05c.11,0,.23.07.25-.07ZM40.03,156.12l-.22-.19-.03.21.25-.02ZM36.04,156.42l-.09-.1-.12.09h.2ZM36.66,156.52l-.11-.07-.14.19.24-.13ZM38.04,156.56l.09-.14-.08-.07h-.07s.07.21.07.21ZM39.9,156.29v.08c.17.17.24-.02.19-.2l-.19.12ZM35.92,156.8c-.02-.28-.22-.27-.2.02l.2-.02ZM38.6,156.56l-.06-.18h-.2s.08.19.08.19h.19ZM43.9,156.19c0-.11.07-.23-.07-.25l.02.26h.05ZM44.49,158.9c-.09,0-.15.01-.19.09l.11.07.09-.16ZM44.58,159.93v-.08s-.11-.07-.11-.07l-.04.16h.15Z"/> <path class="cls-3" d="M29.31,138.63c-.21.03-.38.24-.58.3s-.1-.02-.29.09c-.31.19-.19-.19-.44,0l-.09-.1v.2c-.03.06-.52.2-.6.21-.01,0-.12-.15-.24-.13l-.04.16.21.03c-.33.05-.61.26-.9.4-.92.44-1.79.81-2.66,1.35-1.36.84-2.39,1.92-3.48,3.04-.04.04-.29.18-.3.19-.05.07.08.19-.2.16.08.18-.03.42-.24.35-.19.12.15.06,0,.3-.05.07-.02-.15-.16-.09l-.14.19.15-.04c0,.4-.72-.1-.47.41l-.15.04c-.05.18,0,.38-.05.56-.09.3-.33.56-.46.81-.85,1.7-1.54,3.62-1.73,5.53,0,.1-.09.18-.09.26,0,.1.16.46.14.48l-.14.02c.04.17-.1.32-.11.46-.04.4.07.99,0,1.38,0,.04-.1.04-.1.07,0,.07.1.18.08.27-.33-.04-.37.46-.02.31l-.09.21-.14.04c.07.18.16.12.31.1v.44s-.16.07-.16.07h.2s.01.16.01.16c-.24,0-.19.13.01.13l-.11.24-.09-.2c-.16.03-.19.23-.39.19l.04-.2.24-.08h-.2s.04-.14.04-.14l-.2.02.11.14c-.28.06.03.29-.19.43l-.08-.02c.17.27.18.93.62.75.07.05-.22.33-.28.31.03.14.05.24.18.31l.18.77c.05.07.53.15.43.34.21.05.12-.18.29-.18l-.03.28c.1,0,.12.2.13.3,0,.02-.18.16-.12.3l.12-.11.14.17h-.15s.02.19.02.19c-.11-.07-.28-.06-.32-.21l.09-.11c0-.12-.27-.17-.14-.38h-.2c-.19.25,0,.44.21.59l-.04.24.35-.03.02.21.09-.16.09.1.22-.08c-.06.28.2.31-.1.55l.16.14c-.06.1-.06.24-.09.33-.03.08-.29.22.09.22-.06-.13-.05-.17.05-.26.07.22.29.08.37.17.04.04.17.43.22.53.37.71.95,1.58,1.39,2.13.08.09.3.28.33.34.03.06-.02.13,0,.15,0,.01.21.1.29.19.27.29.51.68.82.94.08.07.19.05.24.11.09.11.11.22.28.4.92.97,2.2,1.86,3.36,2.51.15.08.56.38.59.39.91.42,2.03.86,2.98,1.14.8.24,1.69.34,2.53.44.3.04.79,0,1.09.09.04.01.05.1.07.1.08,0,.13-.1.2-.11.05,0,.3.09.36.09.46.02.86-.06,1.31-.1.22-.02.41.07.63-.05l-.04.16c.16-.01.06-.13.27-.17.44-.09.89-.07,1.3-.22l-.12.11c.06.31.24-.1.28-.13.05-.03.48-.17.51-.15,0,.17-.17.16-.18.18-.03.03.02.13,0,.19-.01.02-.26.15-.17.23s.08-.11.16-.12c.11-.02.23-.02.34.03v-.16c.21.17.78.07.78-.24l.1-.04c.03.35.34.15.58.21.14.13-.53.38-.62.4-.3.1-.68.1-.94.19-.21.07-.37.22-.64.27-.3.06-.64-.05-.92.09.08-.22-.13-.23-.3-.29-.06,0,.01.14-.02.2,0,.02-.34.22-.36.23-.16.06-.4-.09-.58.02l-.04-.2c-.14.37-.5.23-.8.25-.44.03-1.02.08-1.46.05-.33-.02-.65-.14-1.03-.17-1.11-.1-3.17-.53-4.21-.97-.23-.1-.32-.31-.6-.21l.06.1c-.27.08-.23-.23-.33-.31-.08-.06-.37-.08-.49-.15-.15-.08-.28-.28-.43-.33-.12-.04-.24-.01-.37-.07-.25-.11-.67-.52-.95-.61-.09-.03-.18.06-.27.06-.05,0-.05-.1-.1-.12-.19-.1-.34.06-.23-.37-.55.18-.34-.38-.4-.43-.01-.01-.1,0-.14-.02-.17-.11-.38-.33-.6-.36-.19-.03-.32.15-.46-.06l.25-.07c-.1-.13-.45-.12-.18-.22v-.07c-.17-.06-.3-.36-.39-.43-.07-.05-.28.11-.18-.19-.25-.08-.19-.31.04-.14,0-.22-.21-.1-.34-.13-.05-.01-.32-.06-.34-.07-.01-.01-.02-.25-.07-.34-.03-.07-.22-.13-.24-.28l-.05-.02-.06.11c-.29-.06-.18-.3-.23-.41-.03-.07-.31-.16-.23-.43l-.15.07c0-.22-.32-.36-.4-.47-.07-.1-.08-.28-.17-.4-.15-.2-.4-.23-.27-.61-.39.14-.27-.42-.29-.44-.01,0-.1.04-.16-.02-.05-.05-.08-.21-.13-.28-.43-.7-.69-1.47-1.07-2.24-.04-.08-.14-.12-.15-.16-.02-.07.11-.14.07-.25-.03-.1-.27-.19-.32-.3-.03-.08-.07-.47-.06-.55,0-.04.11-.04.1-.07-.05-.14-.21-.16-.28-.23-.13-.15-.08-.84-.19-1.08l.11.07c.06-.18-.11-.21-.11-.22,0-.11.07-.2,0-.36-.05-.13-.33-.19-.01-.27l-.22-.16.1-.04c-.07-.21-.27-.44,0-.57,0-.05-.08,0-.1-.04-.06-.16-.02-.71-.15-.93.2-.16-.06-.34-.06-.46,0-.1.14-.62.12-.73,0-.03-.09-.02-.11-.06-.06-.17.06-1.11.08-1.35.08-1,.19-1.84.43-2.83.3-1.25.74-2.35,1.27-3.54.17-.38.14-.44.38-.78.17-.23.21-.63.28-.88l.1.04c-.03-.31.07-.29.23-.44.05-.05,0-.14.13-.11l.06.1c-.08-.27.1-.21.16-.29.05-.06.08-.35.15-.47.07-.11.26-.22.38-.35.15-.17.28-.52.46-.66.1-.08.25-.1.32-.16s.07-.19.13-.27c.41-.53,1.13-1.3,1.71-1.59.08-.04.18-.01.25-.06.13-.1.08-.27.14-.33.16-.13.59-.47.77-.57.1-.06.48-.15.5-.17.02-.03,0-.13.04-.18.03-.02.4-.15.49-.2.8-.42,1.57-.78,2.34-1.14.94-.44,1.87-.55,2.9-.73.16-.03.5-.25.58-.02-.25.14-.25.37-.23.64ZM29.04,138.34c.03-.05-.04-.12-.09-.14-.08.17-.19.06-.3.08-.11.02-.18.19-.38.08l-.07.34c.16.17.23-.15.41.04l.11-.22.14.14c-.05-.21.15-.29.17-.33ZM27.79,138.62l-.18-.08-.11.05-.08.41.64-.21c.04-.18-.23-.03-.31-.08l.03-.1ZM27.28,138.62l-.19.09.26.11-.08-.19ZM26.64,138.87c-.14,0-.36.24-.15.27.1.01.19-.18.15-.27ZM26.98,139.2c.05-.06-.12-.2-.16-.14s.12.2.16.14ZM25.2,139.78c.06-.07-.15-.21-.21-.14s.15.21.21.14ZM24.8,139.92l-.33-.08c-.05.18-.34.1-.31.34.18-.06.24.08.38.12l.25-.38ZM23.54,140.69l-.03.13.16.04.03-.13-.16-.04ZM19.54,144.38c-.02-.2-.22-.19-.2.02l.2-.02ZM19.78,144.21l-.09.03.07.23.09-.03-.07-.23ZM19.42,144.76c-.09-.1-.08-.18-.1-.3-.35-.13-.04.43.1.3ZM19.21,144.67h-.1s.02.21.02.21c.1-.04.1-.12.08-.21ZM18.92,144.86c-.33.03-.41.41-.55.65-.12.2-.38.33-.3.62l.08-.21c.47.23.31.03.37-.19s.17-.36.28-.52c.06-.09-.01-.22.19-.19l-.07-.15ZM18.17,146.17h-.15c0,.12,0,.21.1.26.09-.07.07-.16.05-.26ZM16.57,151.24c.06-.09-.24-.27-.26-.11-.03.21.22.18.26.11ZM16.16,156.42l-.21-.14v.15s.21-.02.21-.02ZM17.05,161.38s.05-.13-.04-.15c0,.13-.13.09-.17.12-.01.01.07.29.15.3l.03-.16.18-.07c0-.1-.1-.02-.15-.04ZM17.7,162.52c-.07-.14-.28-.11-.36,0,.12.03.23-.06.36,0ZM18.26,163.77h-.07c-.05.07-.14.13-.11.22l.19-.12v-.1ZM18.62,163.74l-.1.04.09.19.1-.04-.09-.19ZM28.17,171.35l-.3.05.31.1v-.15ZM30.51,171.93c.11-.24-.21-.26-.26-.11-.04.11.22.09.26.11ZM33.49,171.61s-.14.01-.17.07c-.06.11.05.21.05.28,0,.05-.19.07-.14.2l.25-.02c-.11-.12.14-.26.07-.32-.03-.03-.17.15-.15-.01.04-.03.13-.16.08-.19ZM36.19,171.68c-.04-.13.17-.17,0-.26l-.19.17-.23-.08.07.23.34.08.21-.18-.2.04ZM31.78,171.92h-.33s-.06.14-.06.14c.11-.04.45.06.39-.14ZM34.33,171.95l.19.09.1-.32-.28.23ZM35.28,171.76c-.25,0-.24.2.01.15v-.15ZM33.09,172.32l-.09-.1-.12.09h.2Z"/> <path class="cls-3" d="M27.86,157.78l.07.14-.16-.04.02.21.3-.03.04-.13-.16-.06.07-.11.13.04-.04.11c.13.04.08-.1.12-.12.25-.08.3.14.45.19.06.02.12-.03.18,0,.01,0,.23.2.23.21.01.05-.05.16-.01.24l.25-.07c.14.24-.14.33-.11.53.16-.04.22-.09.36.02l-.08-.3c.42-.15.58.29.88.5,1.34,2.24-.36,4.73-2.78,4.82-.03,0-.03-.09-.07-.09-.77-.14-1.29-.1-2.02-.5-.62-.34-1.4-1.4-1.43-2.13s.1-1.39.52-1.99c.57-.83,1.89-1.45,2.87-1.45.15,0,.25.11.38.03ZM28.16,158.16c-.19-.02-.19.15-.28.26h.24s.04-.26.04-.26ZM27.76,158.25c-.1-.06-.32.24-.28.28l.31.02c.03-.12.03-.2-.03-.31ZM29.04,158.69c-.05-.05-.07-.12-.16-.12-.21,0-.54.16-.78.07,0,.14.12.15.21.14l-.13.27c.19-.06.24.06.35.18l.26-.18c0,.13.05.11.16.09-.06-.18.14-.19.17-.36.02-.08-.05-.06-.08-.08ZM26.19,158.96h-.1s.01.16.01.16h.1s-.01-.16-.01-.16ZM28.31,159.4c-1.41-.72-3.83,1.38-1.91,2.53,1.32.79,3.6-.44,2.8-1.93-.16-.3-.63-.4-.54-.74-.11.07-.21.1-.33.03v.1ZM29.95,159.51c-.18-.03-.05.23-.23.23v.05c.15-.03.04.08.14.14l.26-.23-.17-.19ZM29.59,160.06l-.19.03-.05.15.21.03.03-.21ZM30.05,160.7l-.1.03.25.26.07-.11c-.16.04-.19-.17-.22-.19ZM30.08,161.01c-.18-.02-.26.28-.33.32s-.23-.06-.25.1l.15.03.06.06c-.05-.12.23-.1.34-.19l-.1-.04c-.05-.13.12-.11.13-.27Z"/> <path class="cls-3" d="M47.65,147.71c-.07-.05-.08-.09-.14-.14l.04.2c-.16-.1-.3-.39-.39-.58-.04-.09-.05-.29-.06-.31-.02-.03-.1-.01-.13-.07-.02-.04.03-.18-.02-.24-.05-.07-.15-.08-.21-.14-.14-.15-.05-.37-.12-.55l.36-.19.08.09-.09.11c.12-.01.31.02.34-.13l-.21-.09c.13,0,.45.06.22.16l.36.31c.22.19.25.65.35.81.04.06.14.07.19.12.24.27.37.76.5,1.1.07.2.11.35.17.53.18.52.41,1.06.51,1.55.02.08.06.48.02.51l-.21-.03.1-.06v-.1c-.1-.01-.18-.03-.17-.14l.14-.12-.4.09.12.2c-.15.04-.26.06-.28.23.26-.12.3-.03.51,0l-.04.16c.13,0,.13,0,.17-.12.05.17.22.12.24.13.01,0,0,.25,0,.26-.04.07-.17.01-.08.21l-.22.07c-.03.18.1.15.16.21.02.03.01.1.04.12.07.05.19-.1.16.26l-.14-.19-.06.19c.18.04.18.04.22.22-.24-.06-.15.04-.35.08,0-.06.02-.1.04-.16l-.29.13c0,.09.21.04.26.03,0,.07.02.14.02.21.17.02.2-.08.18-.22.42.05.3.42.33.72s.18.84.13,1.12c-.05.26-.01.15,0,.43,0,.17-.02.54-.15.64.28-.02.1.18.05.33l-.16-.14-.11.19h.3c.01.17,0,.46-.22.43l.12.17c-.24.14-.17.38.06.12-.1.32.26.75-.23.81v.15c-.15-.11-.28-.03-.45-.01,0,.16.1.13.21.09-.16.42.09.3.38.23,0,.2.09.54-.21.54.04-.13,0-.16-.07-.25h.2s-.27-.15-.27-.15v.16s-.18,0-.18,0c-.14.07-.15.24,0,.32.23.12.48-.21.51.4-.35,1.06-.62,2.16-1.15,3.15l-.16-.09c.08.2-.24.31-.26.35-.03.05.03.34-.16.03l-.1.06c-.01.09.08.15.1.21.03.13.1.64.02.73-.01.02-.21.13-.26.25-.05.11.03.36-.15.47l-.18-.09c.16.3-.08.58-.35.65l.11.07c-.06.18-.16.34-.26.49-.08.12-.65.9-.71.91-.04,0-.11-.11-.13-.08.14.22-.17.47-.32.63-.15.15-.17.17-.31.33-.05.06-.16.07-.18.11s.01.13,0,.14c-.01.02-.24-.1-.25.07l.16.04c-.16.05-.3.18-.42.28-.25.21-.37.45-.59.64-.1.09-.4.27-.52.2.02.22-.1.18-.17.26-.1.1-.38.4-.48.45-.36.21-.67.46-1.01.71-.31.23-.64.37-.9.58-.17.13-.34.22-.56.15,0,0,.04.07.03.1-.06.12-.92.36-1.07.51-.24-.18.19-.42.22-.64-.2.05-.21-.21-.42-.2l.21-.1c.07.18.12.03.18.05.01,0,.05.14.17.08l-.08.27.55-.12.06-.5-.16-.12c.12-.05.32-.3.39-.34.48-.27.92-.56,1.38-.82.19-.11.47-.46.71-.54l.28.17.03-.1.23.04s-.04.12-.04.16l-.06-.1h-.1s0,.15,0,.15l-.14.02.06.15-.17.02-.09-.1c.02.17-.17.13-.26.23-.04.06.11.21.2.19l-.14.17.2-.04-.07-.17c.17.02.19-.17.24-.2.09-.06.29-.07.39-.17.02-.05-.06-.12-.06-.14h.12s.02-.14.02-.14c-.12-.06-.25-.11-.28-.26-.09.03,0,.21-.16.22-.03,0-.1-.09-.09-.15.18.03.14-.11.21-.18.41-.38,1.01-.8,1.37-1.21.06-.07.07-.16.13-.22l.06.15c.09-.05.13-.25.14-.27.32-.52,1.04-1.24,1.47-1.87.05-.07-.07-.16.2-.16.01-.33.22-.39.49-.3l-.22-.14c.09-.08.03-.21.05-.26.03-.05.11-.07.14-.12.13-.23.26-.63.56-.67l.1.09.12-.06c-.07.33.27.22.27.1,0-.07-.07-.14-.07-.19,0-.04.16-.01.09-.14l-.2.07-.02-.17.09-.09-.21-.03-.09.11c0-.06-.01-.11,0-.17.02-.12.23-.79.28-.88.17-.28.13-.17.26-.52s.11-.56.55-.55l-.33-.02-.03-.1s.08,0,.09-.05c.06-.15.12-.39.17-.56.06-.19-.07-.42.33-.22l-.02-.26-.04.16c-.18-.05-.19-.24-.19-.4l.17.19c-.11-.35.04-.78.21-1.08l-.11-.04c.13-.36.06-.79.2-1.17l-.11-.12.52.14-.2.04c-.04.14.11.08.11.12,0,.11-.18.18,0,.29.09.01.14-.23.32-.13l.03-.26-.2.07-.04-.41-.22.07-.15-.19-.08.27.05-.58.16.04-.03-.36.19-.1c-.08-.13-.14-.13-.23-.26l.22-.17.18.08c.01-.32-.4-.2-.4.09-.16-.26.09-.14-.01-.37l.18-.07c-.07-.17-.21.07-.24-.13-.02-.14.12-.19.1-.32l-.15.06.07-.13-.13-1.16.16.04c.03-.14-.16-.11-.17-.17,0-.05.04-.12.02-.19-.04-.22-.02-.16-.03-.32,0-.13-.07-.33-.12-.46l.09-.06c-.27-.26-.24-.77-.32-1.14-.05-.26-.05-.28-.08-.54,0-.03-.09-.02-.13-.08-.04-.09-.17-.49-.13-.55h.11c.17-.1-.21-.18-.26-.25-.01-.02-.12-.32-.15-.39-.11-.28-.13-.6-.19-.8-.02-.06-.12-.04-.15-.11-.05-.1-.04-.29-.13-.39,0-.04.09-.02.1-.03-.05.06.12.2.16.14s-.12-.2-.16-.14c0-.01-.01-.07,0-.1.1.07.22.13.33.2.04.02.12,0,.14.03.05.05-.03.33.19.29-.08-.23-.16-.28-.04-.51l-.24-.08-.05.11h-.17c.09-.15.1-.35.06-.54-.02-.09-.09-.07-.1-.08-.02-.05.06-.16-.09-.22-.24-.1-.08.41.03.41-.1.1-.05.26-.07.4ZM47.25,146.08l-.23-.03-.06.21c.09,0,.15-.05.22-.09.04-.02.11.05.07-.09ZM47.4,146.07c-.23-.02-.01.22.06.15l-.06-.15ZM47.33,146.39l-.2-.04c-.01.13.12.13.19.19v-.15ZM47.21,146.71c.01.13.31.08.3,0,0-.11-.24-.03-.3,0ZM47.98,147.24s-.03-.05-.03-.08h-.05s.01.13.01.13l.15.07v-.1s-.07,0-.09-.02ZM48.18,147.45c-.23-.02-.01.22.06.15l-.06-.15ZM48.26,148.28c-.13,0-.16.1-.13.22h.1s.03-.22.03-.22ZM48.73,149.06s.1-.2-.05-.25v.21c-.2-.17-.23,0-.25.2l.11.05c-.26.18-.19.5.07.25.14-.13.06-.26.39-.22-.06-.04-.09-.19-.1-.2-.07-.06-.17-.02-.18-.03ZM49.05,149.76c-.09.07-.35-.06-.29.13l.29-.13ZM49.13,150.12l-.12-.2.07.2-.15.06.31.03v-.15s-.11.06-.11.06ZM49.78,152.92l-.24.1c.11.05.17.07.17.22l.07-.32ZM49.44,153.22c-.23-.14-.15.32.13.24.02-.03-.11-.22-.13-.24ZM49.67,154.69l.02.26h.1s-.02-.27-.02-.27h-.1ZM49.68,155.37l-.25.02c-.06.03.24.17.25-.02ZM49.35,158.57c-.17-.03-.24-.03-.38.08-.04.03-.1-.02-.06.11l.36.07.08-.27ZM49.1,159.38c-.22-.11-.31.47.08.29l-.05-.09.09-.02-.13-.19ZM48.72,159.61c-.25,0-.24.2.01.15v-.15ZM48.65,159.98h-.07s-.11.17-.11.17c.09,0,.15,0,.19-.1v-.08ZM48.87,160.12h-.07s-.11.17-.11.17c.09,0,.15,0,.19-.1v-.08ZM48.48,160.93l-.14-.14-.07.08v.08s.21-.02.21-.02ZM48.55,161.08l-.21-.03c0,.13.1.17.21.14v-.1ZM46.82,164.61s.14-.31.13-.32c-.18-.02-.29.5-.13.32ZM46.42,164.92c-.12-.05-.24.08-.13.13h.31c0-.09-.08-.03-.14-.06-.02-.01-.02-.06-.03-.07ZM44.97,166.75c-.07-.07-.42.07-.44.1-.01.02-.06.44-.04.47.05.06.12.04.18.03l-.05-.2.35-.39ZM43.69,167.9l-.16-.09-.08.27.24-.18ZM42.32,169.06c-.28-.38-.43.32-.74.01-.43.65.21.49.52.16.07.19.24.09.32-.06l-.1.04c-.12-.03-.18-.16-.01-.16ZM41.28,169.41l-.21-.03.14.14h.07s0-.11,0-.11ZM40.97,169.84c.16.04.3,0,.38-.15-.14-.08-.49-.33-.51,0,0,.04.12.15.13.15Z"/> <path class="cls-3" d="M24.54,156.84c-.53.28-1.21.43-1.79.68-.48.21-.94.57-1.38.78-.14.07-.39.11-.55.1-.17-.01-1.04-.29-1.24-.37-.3-.11-.79-.32-.99-.56-.28-.33-.4-.62.05-.85,1.11-.19,2.26-.24,3.36-.46,2.2-.43,4.79-1.04,6.91-1.72.55-.18.57-.27,1.01-.51.63-.34,1.64-.28,2.29,0,.7.31.74,1.45-.04,1.63-.31.07-.78.08-1.11.09-.55.02-1.02-.06-1.56.06-.12.03-.27.14-.31.15-.06,0-.19-.07-.36-.05-1.28.16-2.79.65-4.03,1.02-.1.03-.25,0-.27,0ZM30.83,154.34c-.22-.04-.11.11-.19.2-.06.06-.22.09-.28.17-.04.05-.02.13-.05.17-.05.09-.21-.03-.14.2l.26-.23.11.09c.21-.1-.07-.26.08-.32.21-.09.17.24.16.35.1-.06.06-.2.24-.18,0-.09-.1-.03-.16-.06-.12-.07-.13-.29-.03-.39ZM28.99,154.82c-.23.03-.19.33-.26.49.25-.1.24.06.31.1.2.11.23-.33.49-.28-.11-.32-.3-.31-.54-.11l-.08-.09.09-.11ZM27.83,155.02l-.1.02.07.36.1-.02-.07-.36ZM28.66,155.21l-.21-.03.07.2.14-.17ZM27.26,155.39c-.13,0-.16.1-.13.22l.13-.22ZM24.57,156.09l-.17-.19.02.26.15-.07ZM24.17,156.23s-.04-.13-.09-.15l-.12.06c0,.09.18.12.21.08Z"/> <path class="cls-3" d="M25.43,147.99c.34.14,1.15.58,1.38.85.29.33.34.65.12,1.05-.11.2-.4.35-.35.63.35.06.7.11,1.05.11.67,0,1.46-.18,2.09.08.45.2,1.03,1.21.68,1.67-.45.6-1.05.21-1.57.04-.56-.19-.98-.38-1.52-.61-.17-.07-.36-.11-.51-.16-.3-.1-.6-.2-.88-.34-.12.16-.27.27-.4.41-.29.29-1.13,1.36-1.44,1.53-.1.06-.23.03-.35.08-.18.08-.56.42-.81.55-.36.19-1.23.58-1.61.68-.24.06-.53.03-.78.05l-.1-.26c0-.1,1.06-.62,1.25-.76.96-.72,2.18-2.25,2.76-3.3.15-.27.35-.67.21-.99-.01-.03-.07-.02-.09-.05-.03-.04-.04-.12-.08-.15-.05-.04-.18-.05-.28-.14-.38-.32-.33-.9.15-1.07.38-.14.74-.05,1.1.1ZM25.16,151.11l-.37-.17c-.06.22.05.25.21.34v-.12s.16-.05.16-.05ZM24.69,151.61h-.15s.14.16.14.16v-.16ZM28,151.58c-.09,0-.16.07-.14.17l.16.04-.02-.21ZM24.7,152.29l-.07-.2c-.24.08-.16.23.07.2ZM23.5,152.5c0-.08-.03-.11-.09-.15l-.11.22.2-.07ZM23.63,152.85c-.07-.06-.2.15-.13.22s.2-.15.13-.22Z"/> <path class="cls-3" d="M20.15,164.22s.1-.01.15.03c.1.09.14.35.29.43l-.09.09c.11,0,.27.05.34.13.12.13.4.68.44.71.1.09.39.14.44.35l-.2.02.12.2c.31-.32.34.13.44.21.07.05.4.16.49.23.08.06.1.2.17.28.55.58,2.46,1.69,3.2,2.01.23.1.56.09.58.11.01.02,0,.1.02.14.05.05.38.11.44.15.03.02.05.1.11.12.78.39,1.61.59,2.52.76,1.76.32,3.5.43,5.31.32.34-.02.66-.26.95.12-.32-.04-.49.22-.8.12l-.06-.15c.1.18-.29.25-.41.22-.12-.02-.27-.25-.35-.16-.09.11.23.1.07.18-.12.06-.73.13-.87.1-.05-.01-.05-.1-.07-.09-.14.03-.29.29-.34-.07-.18.35-.36.18-.67.16s-.46.17-.63-.2h-.07c.06.08-.31.2-.36.2-.1,0-.15-.11-.23-.13-.56-.13-1.29-.07-1.95-.25-.16-.05-.36-.07-.35-.28l-.16.16c-.19-.15-.43-.11-.6-.16-2.13-.64-4.68-2.14-6.25-3.73-.08-.08-.18,0-.09-.2-.2,0-.41-.28-.56-.43-.51-.53-1.21-1.36-1.63-2.01-.11-.17-.16-.5-.17-.52-.04-.04-.13,0-.19-.07-.1-.11-.12-.38-.24-.49.37-.3-.09-.16-.15-.22-.05-.05-.29-.44-.32-.52-.06-.13.24-.05.24-.2l-.21.07c-.07-.01-.22-.3-.22-.36,0-.02.17-.06.09-.19l-.19-.03c.03-.24-.13-.27-.19-.45-.03-.08.01-.17,0-.2-.02-.04-.31-.19-.12-.36-.18.04-.1-.22-.13-.35h.26s.07.16.08.2c.05.16.16.36.26.52.32.53.55,1.17.86,1.74.13.24.41.19.56.58.07.18.39,1.09.49,1.19Z"/> <path class="cls-3" d="M28.84,139.56s-.06.24-.08.29c-.12.18-.66.32-.88.27l.08-.19c-.25-.09-.14.37-.17.4-.24-.05-.35.16-.52.2-.12.03-.26.01-.39.05-.19.05-.41.32-.44.33-.04,0-.11-.08-.19-.05-.08.02-.37.22-.47.26-.14.06-.41.1-.52.16-.06.03,0,.12-.05.16-.2.14-.6.28-.83.43-.94.6-1.81,1.3-2.63,2.04-.56.5-1.09,1.01-1.55,1.6-.13.17-.19.42-.33.57-.11.13-.29.17-.38.34-.09.16-.14.45-.22.62-.77,1.56-1.31,2.88-1.66,4.59-.08.36-.03.45-.06.75,0,.02-.14.11-.17.25-.05.25.06.39.06.5,0,.03-.16.42-.18.55-.02.13.03.38.02.44-.01.06-.11.05-.13.13-.03.1.07.45-.11.58l.11.09-.28.2c-.23-.3-.07-.72-.06-1.07,0-.29-.02-.56-.09-.82-.12-.42.13-.46.22-.75.11-.36.16-1.13.3-1.45.04-.09.36-.29.07-.38.04-.05.08-.1.1-.15.36-1.19.72-2.26,1.38-3.3.16-.25.22-.5.41-.79.04-.06.32-.45.34-.47.06-.04.13-.04.2-.04-.12-.22-.02-.17,0-.23.03-.05.02-.14.06-.17.07-.06.31-.02.32-.18,0-.07-.12-.2.1-.27.12-.04.09.2.24-.13l-.11-.04c.02-.14.14-.13.17-.16,1.83-2.16,3.23-3.12,5.76-4.35.69-.33,1.06-.39,1.79-.56.24-.06.45-.33.77-.22Z"/> <path class="cls-3" d="M30.29,138.08l-.18-.04c.02.09-.21.14-.22.13-.02-.02,0-.19-.17-.22.04-.05.07-.11.13-.13.24-.1.84-.06,1.15-.11.48-.09.7-.24,1.24-.2.4.03.8,0,1.2.02.35.02.76.12,1.17.18.92.12,2.23.33,3.12.64.15.05.2.21.28.25.14.06.19-.05.23-.05.09,0,.37.17.42.25.02.03,0,.28.11-.01h.09c.08.06.64.16.56.31l-.46-.06.08.19c.11-.02.28.03.37.01.16-.04.1-.16.4-.06.27.09.23.24.32.3.05.03.14-.05.25-.03.05.01.88.48.93.52.09.07.09.18.1.19.04.03.15-.02.21-.01.05,0,.09.16.2.14.05.2-.25.09-.33.03l-.1.32c-.07.01-.13-.24-.13-.27,0-.06.15-.07.14-.15l-.25.05-.13-.32c-.25-.07-.22.09-.29.15-.05.05-.19-.04-.19.09h.25c-.14.32-.21.43-.45.1l.14-.14-.2.04v.13c-.05.05-.22-.09-.21-.19l.21.03.02-.37s.24.17.31.05c-.25-.19-.53-.25-.82-.37-.14.05.03.41-.12.37-.19-.05,0-.12,0-.14.12-.69-.29-.54-.41-.08-.1.02-.02-.11-.09-.15-.03-.02-.21-.04-.23-.03-.09.11.15.17.12.2l-.25.07.03-.26-.45.04.04-.16c-.31.12-.59.06-.75-.23-.27.16-.5-.06-.76-.11-.34-.08-.71-.1-1.07-.18-.17-.04-.46.04-.42-.2l-.06.16c-.3-.14-.66-.11-1-.15-.71-.08-1.53-.21-2.26-.18v-.05s-.31.03-.31.03v.05c-.13,0-.52.1-.57.09-.08-.01-.14-.07-.35-.08-.07,0-.18-.07-.23-.06-.03,0-.19.42-.42.17l.09-.14-.18-.04c-.13.46-.54.17-.81.44-.15-.17.54-.52.63-.63l.09.18.2-.05-.05-.09.12-.07-.04-.1c.14-.05.08.11.15.15.17.08.38-.13.35-.27s-.4.06-.51.02v.1ZM34.87,138.14s.05-.15-.01-.18c-.36-.17-.16.34.01.18ZM37.97,138.7h-.1s-.03.22-.03.22h.15s-.02-.22-.02-.22Z"/> <path class="cls-3" d="M32.1,138.44v.05s-.3.03-.3.03v-.05c.1,0,.2-.02.3-.03Z"/> <path class="cls-3" d="M46.56,162.24c-.01.12.13.18.1.3-.1.43-.58.92-.74,1.33-.88,1.23-1.88,2.35-3.01,3.33-.21.09-.45.38-.62.47-.23.13-.2-.07-.23-.06-.11.09-.03.15,0,.26l-.21-.03v.16c-.1-.2-.19-.1-.08.06l-.1-.04c-.03.18-.12.23-.29.23l.06.1-.91.49c-.28-.07-.09.06-.19.13-.14.1-.41.1-.54.24-.1.03-.21-.13-.19-.23.24-.12.46-.31.7-.48.37-.27.85-.66,1.33-.82.12-.04.24,0,.35-.05l-.11-.09c.18.03.14-.12.21-.18.1-.09.26-.2.38-.3.79-.66,1.64-1.43,2.31-2.24.09-.11.23-.45.35-.54.07-.06.16,0,.17-.01.04-.04.38-.77.49-.93.17-.26.42-.48.57-.77l.06.1.15-.12-.1-.23.09-.09Z"/> <path class="cls-3" d="M36.96,139.76c.06.03.17-.02.26,0,.19.05.87.23,1,.31.03.02.11.14.1.15-.34.19-.37.06-.66-.02-.45-.12-.91-.22-1.35-.36l-.06-.12.2-.02-.09-.15-.21.23-.09-.14c-.44.17-.96-.09-1.38-.14-.73-.08-1.55-.07-2.26-.1-.29-.01-.54-.07-.83,0l.04-.11c-.21.11-.27-.08-.29-.08-.09,0-.22.21-.35.23-.06,0-.11-.06-.15-.05-.36.03-.74.13-1.05.12-.04,0-.03-.09-.04-.1h-.1c-.14.39-.66.64-.51,0l.13.04c.05-.21.25-.09.4-.11.69-.12,1.43-.31,2.16-.33,1.66-.03,3.64.04,5.14.73Z"/> <path class="cls-3" d="M45.62,145.97l.18-.02c.07.1.09.22.16.32.15.22.33.47.48.72.53.91.99,1.87,1.34,2.87l-.08.18.11.02c-.08.24.02.15.06.21.15.23.1.33.15.54.14.51.29,1.02.37,1.52.01.1.07.52.06.57,0,.01-.28.16,0,.11.1.34.05.67.08,1l-.16.13c-.17-.12-.01-.35-.02-.49-.02-.19-.18-.66-.23-.91-.07-.35-.08-.43-.19-.79-.02-.08-.09-.37.04-.32l-.17-.17.15-.04-.11-.07.09-.09-.21-.07c-.06-.15-.04-.43-.07-.56-.02-.06-.1-.1-.12-.19-.02-.08,0-.27-.06-.39l.1.02-.08-.28-.14.17c0-.17-.2-.41,0-.49-.21-.11-.43-.38-.41-.63,0-.01.18-.1.09-.2-.1-.11-.07.14-.14.12-.06-.21.15-.11.05-.32-.07-.15-.1-.14-.24-.08.04-.19-.2-.33-.2-.48,0-.02.17-.06.09-.19-.3.16-.15-.18-.17-.19-.01,0-.1.03-.14,0-.03-.02-.05-.18-.13-.21l.1-.03.03-.21-.25.02c-.11-.19-.08-.37-.06-.58-.03-.08-.15-.05-.19-.08-.12-.1-.13-.12-.28-.23,0,0,.02-.08,0-.1-.05-.06-.17,0-.14-.14l.15-.06c-.27.04-.22-.09-.32-.2-.14-.16-.39-.31-.3-.52h-.15s.01-.4.12-.34c.22.22.38.49.57.73.15.19.27.08.14.43Z"/> <path class="cls-3" d="M48.14,158.73l-.16-.09c-.02.14.07.26.08.38.01.14-.33,1.2-.42,1.36-.04.07-.09.11-.17.12l.11.07c-.05.22-.19.42-.27.63-.04.11-.02.24-.05.32s-.26.19-.33.28l-.12-.14.14-.12-.15-.04s.22-.18.22-.19c.03-.12-.08-.25-.06-.29,0-.02.14-.08.21-.18.15-.25.11-.55.26-.78.03-.05.13-.07.14-.09,0-.02-.03-.25.01-.4.02-.06.09-.06.09-.1.02-.09.04-.57.06-.6l.16.04-.1-.22.18-.88c.06-.11.32-.09.37.05l-.21.88Z"/> <path class="cls-3" d="M17.23,155.29c-.03.06.03.28.02.3-.02.03-.13.05-.13.1,0,.06.09.13.1.2.01.08-.08.2-.05.32.01.06.08.1.09.15.02.1-.16.48-.14.5l.16.09-.15.04.04.38h-.15s-.11-.57-.11-.57l.04-.11.1.02c.02-.14-.04-.07-.11-.12l.08-.24-.16-.04c.15,0,.2-.09.23-.23l-.24.12.09-.14c-.18-.06-.14-.37-.15-.55l.44-.23Z"/> <path class="cls-3" d="M45.93,144.44s-.03.07.02.12c.16.16.71.35.4.54.16.12.18.18-.03.19l-.06.21-.05-.14h-.14c.08-.21-.11-.28-.14-.33-.03-.06-.01-.13-.03-.15-.09-.13-.3-.07-.34-.17l-.02-.22c.09-.04.31-.09.39-.03Z"/> <path class="cls-3" d="M48.5,156.98l-.2.02c0,.12.15-.05.16.12,0,.03-.11.49-.13.51-.16.15-.22.03-.25-.14l.15-.06-.2.02c.15-.18.09-1.17.23-1.21.36.08.22.49.24.76ZM48.43,156.73c-.31,0-.22.33,0,.08v-.08Z"/> <path class="cls-3" d="M17.32,157.92h.08c-.06.21.06.14.07.19.06.18-.02.44.01.55.02.09.22.21.17.38l-.14-.09-.19.07-.11-.35.2-.04c-.1-.06-.09-.12-.07-.23l-.2.02-.09-.58.06-.07.13.03.05-.32c.21.1-.03.37.03.45Z"/> <path class="cls-3" d="M43.87,143.71s.11,0,.04.12h.15c-.07.52.31.37.4.45.06.05.07.21.22.24l-.09.16.26.05c-.41.24-.36-.26-.68-.25l.03-.21-.21-.04.04-.11c-.26.04-.21-.08-.29-.16-.14-.15-.21-.12-.06-.37.1-.03.13.06.18.12Z"/> <path class="cls-3" d="M41.74,141.12h-.09c.06-.23-.22-.38.02-.61l.8.19c.02.14-.07.18-.19.17l-.04-.15c-.14,0-.19.19-.23.21-.08.06-.31-.02-.28.19l.25-.02v.15s-.24.01-.24.01l-.02-.15Z"/> <path class="cls-3" d="M42.92,141.22v.15s.24-.07.24-.07c.06.11-.02.25.14.27l-.04.18-.34.07-.07-.23c-.15-.03-.08.13-.19.17v-.16c-.07-.04-.15,0-.13-.14.02-.03.21-.08.25-.11.05-.04,0-.17.14-.14Z"/> <path class="cls-3" d="M37.77,169.99c-.11.3-.61.35-.85.18,0,.13-.12.22-.24.23,0-.1-.06-.31.04-.37.13-.07.13.09.17.09.23.02.46-.11.62-.26l.25.13Z"/> <path class="cls-3" d="M17.81,159.71l-.1-.04s.14.21-.03.26c0-.13-.28-.42-.28-.48-.06-.47.47-.08.42.26Z"/> <path class="cls-3" d="M16.58,158.41c.08.06-.07.37-.09.45-.02.11.12.22-.2.3l.04-.18-.11-.05c0-.19.13-.26.21-.37,0-.01.02-.27.15-.15Z"/> <path class="cls-3" d="M37.38,170.87s.27.17.23.22c-.26-.11-.25.24-.51.25l-.2-.19c0-.15.29-.06.3-.08l.03-.19s.09-.04.14-.02Z"/> <path class="cls-3" d="M44.77,143.24c-.03.2.18.37.36.29l.04.14c-.1.02-.15-.06-.24-.08-.28-.06-.5.01-.57-.42l.2.19.21-.12Z"/> <path class="cls-3" d="M48.57,154.33l.02.38c-.14.25-.26-.06-.11-.21h-.2s.29-.16.29-.16Z"/> <path class="cls-3" d="M40.6,141.3s.1,0,.14.03c.04.04.05.16.06.17.03.02.16-.12.23-.02l.05.31c-.21.05-.2-.09-.28-.19-.05-.07-.15,0-.06-.19l-.3.08.09-.14-.17-.17c.17-.06.16.07.23.12Z"/> <path class="cls-3" d="M45.1,143.78c.09,0,.29.41.15.5l-.25-.32.1-.18Z"/> <path class="cls-3" d="M41.43,141.77l.03.08h.17s.05.25.05.25c-.06.06-.63-.24-.24-.33Z"/> <polygon class="cls-3" points="20.91 168.52 20.54 168.32 20.62 168.03 20.91 168.52"/> <path class="cls-3" d="M43.55,142.1c.1.11-.28.46-.24.13h-.2c.06-.19.3.02.44-.13Z"/> <path class="cls-3" d="M36.48,170.36c.04.21-.27.17-.39.14.05-.17.27-.12.39-.14Z"/> <polygon class="cls-3" points="29.08 156.47 28.72 156.43 28.93 156.23 29.08 156.47"/> <path class="cls-3" d="M42.38,141.53c-.1.02-.03-.12-.08-.19-.02-.02-.13.03-.1-.11l.24-.18-.06.47Z"/> <path class="cls-3" d="M48.53,155s.02.07,0,.09l-.24.03-.03-.31.27.18-.06-.15h.1s.06.12.06.12c-.02.04-.09.02-.1.03Z"/> <polygon class="cls-3" points="43.49 142.57 43.47 142.36 43.74 142.47 43.49 142.57"/> <polygon class="cls-3" points="38.89 169.42 39.14 169.39 39.16 169.55 38.9 169.57 38.89 169.42"/> <path class="cls-3" d="M38.91,140.69l-.26-.08c.01-.29.24-.13.26.08Z"/> <polygon class="cls-3" points="16.31 157.66 16.27 157.76 16.07 157.78 16.09 157.62 16.31 157.66"/> <polygon class="cls-3" points="48.53 155.63 48.56 155.88 48.29 155.75 48.53 155.63"/> <polygon class="cls-3" points="48.35 155.85 48.45 156.02 48.33 156.17 48.36 156.01 48.21 155.99 48.35 155.85"/> <polygon class="cls-3" points="46.66 162.18 46.8 162.07 46.7 162.33 46.6 162.11 46.66 162.18"/> <path class="cls-3" d="M39.69,140.93l.25-.02-.06.15c-.17.03-.18-.12-.19-.13,0,0-.07.02-.11-.03-.03-.04-.14-.24-.12-.26.17-.06.21.28.23.29Z"/> <path class="cls-3" d="M44,141.95l-.2.07-.02-.26c.08-.04.26.12.22.19Z"/> <path class="cls-3" d="M15,155.44c.15,0,.15.35.06.36-.12,0-.02-.28-.06-.36Z"/> <polygon class="cls-3" points="49.62 157.61 49.85 157.33 49.8 157.59 49.62 157.61"/> <path class="cls-3" d="M38.32,169.88l-.21-.03v-.08s.06-.08.06-.08c.12,0,.15.09.14.19Z"/> <path class="cls-3" d="M16.74,159.02s-.04.31-.12.32c-.02-.12-.06-.32.12-.32Z"/> <polygon class="cls-3" points="48.16 162.28 48.27 162.31 48.2 162.59 48.09 162.57 48.16 162.28"/> <path class="cls-3" d="M44.55,143.05l-.25.02c0-.22.16-.19.25-.02Z"/> <path class="cls-3" d="M45.62,143.63l-.26-.03v-.05s.16-.06.16-.06c.07.03.1.07.09.14Z"/> <polygon class="cls-3" points="16.47 157.75 16.49 157.95 16.34 157.97 16.37 157.76 16.47 157.75"/> <path class="cls-3" d="M38.82,170.36l.16.12c-.12.17-.22.06-.16-.12Z"/> <polygon class="cls-3" points="45.23 143.3 45.13 143.31 45.12 143.1 45.19 143.1 45.27 143.17 45.23 143.3"/> <path class="cls-3" d="M38.97,170.35l.19-.12c.02.09.02.15-.06.21l-.13-.09Z"/> <polygon class="cls-3" points="40.67 140.48 40.87 140.47 40.88 140.57 40.68 140.59 40.67 140.48"/> <path class="cls-3" d="M39.6,139.85v.1s-.06,0-.06,0c-.06-.07-.2-.06-.19-.14l.26.03Z"/> <path class="cls-3" d="M16.88,159.48l-.16-.04v-.08s.06-.08.06-.08c.08.05.1.1.09.2Z"/> <path class="cls-3" d="M43.07,142.97c-.02.1-.1.13-.19.12v-.1s.19-.02.19-.02Z"/> <polygon class="cls-3" points="40.05 169.89 40.06 169.99 39.91 170 39.89 169.85 40.05 169.89"/> <polygon class="cls-3" points="44.93 142.75 44.94 142.86 44.79 142.92 44.78 142.77 44.93 142.75"/> <path class="cls-3" d="M15.22,156.19c-.02.07-.14-.17-.12-.25.12.02.12.15.12.25Z"/> <polygon class="cls-3" points="46.63 144.73 46.7 144.93 46.53 144.82 46.53 144.74 46.63 144.73"/> <path class="cls-3" d="M48.46,155.37c-.02.1-.1.13-.19.12v-.1s.19-.02.19-.02Z"/> <path class="cls-3" d="M44.54,142.37l.06.15c-.08.07-.29-.17-.06-.15Z"/> <path class="cls-3" d="M43.62,141.68c-.09-.03-.18-.1-.17-.19.09.03.18.1.17.19Z"/> <path class="cls-3" d="M42.47,141.36c-.02-.09.05-.18.13-.22.02.09-.05.18-.13.22Z"/> <polygon class="cls-3" points="39.58 139.64 39.37 139.64 39.49 139.55 39.58 139.64"/> <polygon class="cls-3" points="44.5 142.63 44.64 142.83 44.56 142.88 44.42 142.69 44.5 142.63"/> </g></svg>');
        $('#log > div > button').css('color', '#faf6f5');
        $('#log > div > button:nth-of-type(1) > img, #log > div > button:nth-of-type(4) > img').css('filter', 'brightness(0) saturate(100%) invert(99%) sepia(4%) saturate(8%) hue-rotate(352deg) brightness(113%) contrast(93%)');

        $('#ticketText').html(`
            <p>${comp[0]}<br>${round}</p>    
            <p>${home[0]} ${homeScore}:${awayScore} ${away[0]}</p>    
            <p>${y}년 ${m}월 ${d}일(${dayName}) ${t}</p>    
            <p></p>    
            <p>${safeComment}</p>    
        `)

        if (seat[0] == '') $('#ticketText > p:nth-of-type(4)').text(stadium || '');
        else if (seat[1] == '') $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역`);
        else if (seat[2] == '') $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역 ${seat[1]}열`);
        else $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역 ${seat[1]}열 ${seat[2]}`);
    } else if (style == 2) {
        $('#log > svg').remove();
        $('#log > img').attr('src', './files/티켓 2.svg');
        $('#log').append('<svg id="style2" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 220"><foreignObject x="10" y="140" width="80" height="60"> <div xmlns="http://www.w3.org/1999/xhtml" id="ticketText"></div></foreignObject><g id="stamp"> <path class="cls-1" d="M86.99,183.85l-.09.07s.08,0,.11.03c.03.03.13.71.15.82.2,1.24.35,2.49.52,3.74.03.22.21.67.16.87-.02.08.02.09-.1.08l-.07-.2-.03.24.16.04c.07.65-.04,1.27-.12,1.9-.02.16-.08.41-.08.46-.04.34-.02.69-.11,1.09-.02.1-.21.67-.27.67l-.39-.12c-.03-.5,0-1-.13-1.49l.1-.03-.06-.13-.09.11c-.11-.2-.05-.36-.05-.54,0-.02-.08-.01-.1-.05-.29-.87-.5-2.03-.67-2.94-.05-.28.17-.24,0-.39l-1.39.67c-.18.1-.7,0-.83.05-.07.03-.33.27-.44.29l-.03-.1h-.1c.02.17-.34.21-.47.24-.98.29-2.92.83-3.69,1.51-.11.09-.1.24-.28.29-.16.05-.75-.2-.88-.32-.04-.04-.37-.49-.39-.54-.1-.2-.13-.42-.21-.63,0-.31.22-.54.29-.78.13-.45.12-1.77-.23-2.11-.11-.11-.26-.12-.28-.14-.03-.03-.01-.13-.02-.14,0,0-.09.06-.2.05-.26-.03-.68-.3-.61-.62.02-.08.12-.1.16-.16.04-.07.04-.16.1-.22.22-.22.87-.31,1.19-.36.79-.12,2.18-.41,2.87-.84.3-.18.1-.16.08-.29-.01-.06.06-.17.05-.26,0-.11-.1-.25-.1-.36,0-.07.08-.16.06-.18,0,0-.07.01-.09-.02-.1-.21.02-.54-.16-.74-.06-.01-.59.06-.67.09-.09.03-.49.25-.62.33-.26.14-.55.41-.81.5-.58.21-1.89-.2-2.34-.63-.48-.45-.01-.61.4-.7,1.29-.29,2.68-.28,3.88-1.02.14-.08.13-.21.32-.25.21-.05.48-.05.68.03.06.03.07.09.11.11.28.14,1.07.38,1.18.66.18.48-.01.51-.14.86-.14.37-.01.86-.29,1.09l.11.04c0,.16-.11.45-.09.59.01.15.21.14.31.22.13.1.38.43.4.59.07.57-.73.68-1.13.79-.15.04-.41.08-.62.14-.68.19-1.35.41-2.03.57.13.19.04.43.07.58s.29.51.04.63c.22.24.1.64.18.94.09-.06.15.03.25,0,.12-.02.23-.13.33-.15,1.14-.31,2.28-.63,3.43-.94.62-.17,1.4-.4,2.01-.65.04-.01.17-.28.37-.24-.05-.38-.09-.77-.15-1.15-.15-.92-.38-1.88-.49-2.82-.02-.18-.21-.48,0-.57-.11-.1-.29-.5-.1-.56-.08-.08-.23-.73-.2-.82s.18-.07.11-.24l-.14.12c-.02-.26-.04-.53-.14-.77-.17-.41-1.19-1.13-1.58-1.38-.15-.1-.33-.08-.42-.29l.09-.04c-.2-.54.65-.55,1.01-.55.41,0,1.02.19,1.45.28.37.08,1.1.4,1.23.78l.19,1.77c.33.78.31,1.75.46,2.57.04.21.17.43.2.67,0,.07-.08.16-.02.27ZM85.43,178.6l-.26-.03.14.14.11-.11ZM85.18,178.68l-.29.1c.13.07.19.11.23.26l.25-.02-.18-.35ZM84.93,179.32h-.07c-.08.08-.13.16-.1.28.11.04.22-.24.18-.28ZM77.58,181.89h-.15s.14.16.14.16v-.16ZM78.66,182.01s.06.15.09.15c.14-.01-.02-.23-.09-.15ZM85.12,181.48v.26s.08,0,.08,0v-.26s-.08,0-.08,0ZM85.72,181.95l-.04.2.1.02.04-.2-.1-.02ZM86.58,183.07l.09-.09-.09-.12v.21ZM81.15,183.81l-.14-.19-.11.19h.25ZM86.25,183.36l-.15-.08-.13.31.23-.03.04-.1c-.11-.08-.13-.1.01-.11ZM81.31,185.09c.05-.06-.12-.2-.16-.14s.12.2.16.14ZM85.89,185.05s.06.15.09.15c.14-.01-.02-.23-.09-.15ZM78,186.22l-.22-.19-.04.16.26.03ZM86.68,185.4l-.3.1c.09.13.19.08.31.1l-.02-.21ZM86.03,185.56l-.3.03v.05c.13,0,.27.09.3-.08ZM86.72,185.91c.16-.08.08-.22-.07-.2l.07.2ZM85.28,187.44c.09-.03.09-.16.16-.22.13-.13.42-.07.41-.29-.21.08-.4.17-.58.26l.02.25ZM84.4,187.88l-.17-.24.04.15-.2.07v.21s.2-.02.2-.02l-.11-.14.25-.02ZM82.25,188.28l-.2.07v.05s.21-.02.21-.02v-.1ZM84.02,188.13l-.14.09.12.22c-.16-.02-.27.04-.34.19.25.05.26-.18.49-.2l-.11-.04.09-.19-.12.04.02-.11ZM78.67,188.71c-.1-.02-.16-.02-.25.02v.05c.11,0,.23.07.25-.07ZM82.53,188.62l-.22-.19-.03.21.25-.02ZM78.54,188.92l-.09-.1-.12.09h.2ZM79.16,189.02l-.11-.07-.14.19.24-.13ZM80.54,189.06l.09-.14-.08-.07h-.07s.07.21.07.21ZM82.4,188.79v.08c.17.17.24-.02.19-.2l-.19.12ZM78.42,189.3c-.02-.28-.22-.27-.2.02l.2-.02ZM81.1,189.06l-.06-.18h-.2s.08.19.08.19h.19ZM86.4,188.69c0-.11.07-.23-.07-.25l.02.26h.05ZM86.99,191.4c-.09,0-.15.01-.19.09l.11.07.09-.16ZM87.08,192.43v-.08s-.11-.07-.11-.07l-.04.16h.15Z"/> <path class="cls-1" d="M71.81,171.13c-.21.03-.38.24-.58.3s-.1-.02-.29.09c-.31.19-.19-.19-.44,0l-.09-.1v.2c-.03.06-.52.2-.6.21-.01,0-.12-.15-.24-.13l-.04.16.21.03c-.33.05-.61.26-.9.4-.92.44-1.79.81-2.66,1.35-1.36.84-2.39,1.92-3.48,3.04-.04.04-.29.18-.3.19-.05.07.08.19-.2.16.08.18-.03.42-.24.35-.19.12.15.06,0,.3-.05.07-.02-.15-.16-.09l-.14.19.15-.04c0,.4-.72-.1-.47.41l-.15.04c-.05.18,0,.38-.05.56-.09.3-.33.56-.46.81-.85,1.7-1.54,3.62-1.73,5.53,0,.1-.09.18-.09.26,0,.1.16.46.14.48l-.14.02c.04.17-.1.32-.11.46-.04.4.07.99,0,1.38,0,.04-.1.04-.1.07,0,.07.1.18.08.27-.33-.04-.37.46-.02.31l-.09.21-.14.04c.07.18.16.12.31.1v.44s-.16.07-.16.07h.2s.01.16.01.16c-.24,0-.19.13.01.13l-.11.24-.09-.2c-.16.03-.19.23-.39.19l.04-.2.24-.08h-.2s.04-.14.04-.14l-.2.02.11.14c-.28.06.03.29-.19.43l-.08-.02c.17.27.18.93.62.75.07.05-.22.33-.28.31.03.14.05.24.18.31l.18.77c.05.07.53.15.43.34.21.05.12-.18.29-.18l-.03.28c.1,0,.12.2.13.3,0,.02-.18.16-.12.3l.12-.11.14.17h-.15s.02.19.02.19c-.11-.07-.28-.06-.32-.21l.09-.11c0-.12-.27-.17-.14-.38h-.2c-.19.25,0,.44.21.59l-.04.24.35-.03.02.21.09-.16.09.1.22-.08c-.06.28.2.31-.1.55l.16.14c-.06.1-.06.24-.09.33-.03.08-.29.22.09.22-.06-.13-.05-.17.05-.26.07.22.29.08.37.17.04.04.17.43.22.53.37.71.95,1.58,1.39,2.13.08.09.3.28.33.34.03.06-.02.13,0,.15,0,.01.21.1.29.19.27.29.51.68.82.94.08.07.19.05.24.11.09.11.11.22.28.4.92.97,2.2,1.86,3.36,2.51.15.08.56.38.59.39.91.42,2.03.86,2.98,1.14.8.24,1.69.34,2.53.44.3.04.79,0,1.09.09.04.01.05.1.07.1.08,0,.13-.1.2-.11.05,0,.3.09.36.09.46.02.86-.06,1.31-.1.22-.02.41.07.63-.05l-.04.16c.16-.01.06-.13.27-.17.44-.09.89-.07,1.3-.22l-.12.11c.06.31.24-.1.28-.13.05-.03.48-.17.51-.15,0,.17-.17.16-.18.18-.03.03.02.13,0,.19-.01.02-.26.15-.17.23s.08-.11.16-.12c.11-.02.23-.02.34.03v-.16c.21.17.78.07.78-.24l.1-.04c.03.35.34.15.58.21.14.13-.53.38-.62.4-.3.1-.68.1-.94.19-.21.07-.37.22-.64.27-.3.06-.64-.05-.92.09.08-.22-.13-.23-.3-.29-.06,0,.01.14-.02.2,0,.02-.34.22-.36.23-.16.06-.4-.09-.58.02l-.04-.2c-.14.37-.5.23-.8.25-.44.03-1.02.08-1.46.05-.33-.02-.65-.14-1.03-.17-1.11-.1-3.17-.53-4.21-.97-.23-.1-.32-.31-.6-.21l.06.1c-.27.08-.23-.23-.33-.31-.08-.06-.37-.08-.49-.15-.15-.08-.28-.28-.43-.33-.12-.04-.24-.01-.37-.07-.25-.11-.67-.52-.95-.61-.09-.03-.18.06-.27.06-.05,0-.05-.1-.1-.12-.19-.1-.34.06-.23-.37-.55.18-.34-.38-.4-.43-.01-.01-.1,0-.14-.02-.17-.11-.38-.33-.6-.36-.19-.03-.32.15-.46-.06l.25-.07c-.1-.13-.45-.12-.18-.22v-.07c-.17-.06-.3-.36-.39-.43-.07-.05-.28.11-.18-.19-.25-.08-.19-.31.04-.14,0-.22-.21-.1-.34-.13-.05-.01-.32-.06-.34-.07-.01-.01-.02-.25-.07-.34-.03-.07-.22-.13-.24-.28l-.05-.02-.06.11c-.29-.06-.18-.3-.23-.41-.03-.07-.31-.16-.23-.43l-.15.07c0-.22-.32-.36-.4-.47-.07-.1-.08-.28-.17-.4-.15-.2-.4-.23-.27-.61-.39.14-.27-.42-.29-.44-.01,0-.1.04-.16-.02-.05-.05-.08-.21-.13-.28-.43-.7-.69-1.47-1.07-2.24-.04-.08-.14-.12-.15-.16-.02-.07.11-.14.07-.25-.03-.1-.27-.19-.32-.3-.03-.08-.07-.47-.06-.55,0-.04.11-.04.1-.07-.05-.14-.21-.16-.28-.23-.13-.15-.08-.84-.19-1.08l.11.07c.06-.18-.11-.21-.11-.22,0-.11.07-.2,0-.36-.05-.13-.33-.19-.01-.27l-.22-.16.1-.04c-.07-.21-.27-.44,0-.57,0-.05-.08,0-.1-.04-.06-.16-.02-.71-.15-.93.2-.16-.06-.34-.06-.46,0-.1.14-.62.12-.73,0-.03-.09-.02-.11-.06-.06-.17.06-1.11.08-1.35.08-1,.19-1.84.43-2.83.3-1.25.74-2.35,1.27-3.54.17-.38.14-.44.38-.78.17-.23.21-.63.28-.88l.1.04c-.03-.31.07-.29.23-.44.05-.05,0-.14.13-.11l.06.1c-.08-.27.1-.21.16-.29.05-.06.08-.35.15-.47.07-.11.26-.22.38-.35.15-.17.28-.52.46-.66.1-.08.25-.1.32-.16s.07-.19.13-.27c.41-.53,1.13-1.3,1.71-1.59.08-.04.18-.01.25-.06.13-.1.08-.27.14-.33.16-.13.59-.47.77-.57.1-.06.48-.15.5-.17.02-.03,0-.13.04-.18.03-.02.4-.15.49-.2.8-.42,1.57-.78,2.34-1.14.94-.44,1.87-.55,2.9-.73.16-.03.5-.25.58-.02-.25.14-.25.37-.23.64ZM71.54,170.84c.03-.05-.04-.12-.09-.14-.08.17-.19.06-.3.08-.11.02-.18.19-.38.08l-.07.34c.16.17.23-.15.41.04l.11-.22.14.14c-.05-.21.15-.29.17-.33ZM70.29,171.12l-.18-.08-.11.05-.08.41.64-.21c.04-.18-.23-.03-.31-.08l.03-.1ZM69.78,171.12l-.19.09.26.11-.08-.19ZM69.14,171.37c-.14,0-.36.24-.15.27.1.01.19-.18.15-.27ZM69.48,171.7c.05-.06-.12-.2-.16-.14s.12.2.16.14ZM67.7,172.28c.06-.07-.15-.21-.21-.14s.15.21.21.14ZM67.3,172.42l-.33-.08c-.05.18-.34.1-.31.34.18-.06.24.08.38.12l.25-.38ZM66.04,173.19l-.03.13.16.04.03-.13-.16-.04ZM62.04,176.88c-.02-.2-.22-.19-.2.02l.2-.02ZM62.28,176.71l-.09.03.07.23.09-.03-.07-.23ZM61.92,177.26c-.09-.1-.08-.18-.1-.3-.35-.13-.04.43.1.3ZM61.71,177.17h-.1s.02.21.02.21c.1-.04.1-.12.08-.21ZM61.42,177.36c-.33.03-.41.41-.55.65-.12.2-.38.33-.3.62l.08-.21c.47.23.31.03.37-.19s.17-.36.28-.52c.06-.09-.01-.22.19-.19l-.07-.15ZM60.67,178.67h-.15c0,.12,0,.21.1.26.09-.07.07-.16.05-.26ZM59.07,183.74c.06-.09-.24-.27-.26-.11-.03.21.22.18.26.11ZM58.66,188.92l-.21-.14v.15s.21-.02.21-.02ZM59.55,193.88s.05-.13-.04-.15c0,.13-.13.09-.17.12-.01.01.07.29.15.3l.03-.16.18-.07c0-.1-.1-.02-.15-.04ZM60.2,195.02c-.07-.14-.28-.11-.36,0,.12.03.23-.06.36,0ZM60.76,196.27h-.07c-.05.07-.14.13-.11.22l.19-.12v-.1ZM61.12,196.24l-.1.04.09.19.1-.04-.09-.19ZM70.67,203.85l-.3.05.31.1v-.15ZM73.01,204.43c.11-.24-.21-.26-.26-.11-.04.11.22.09.26.11ZM75.99,204.11s-.14.01-.17.07c-.06.11.05.21.05.28,0,.05-.19.07-.14.2l.25-.02c-.11-.12.14-.26.07-.32-.03-.03-.17.15-.15-.01.04-.03.13-.16.08-.19ZM78.69,204.18c-.04-.13.17-.17,0-.26l-.19.17-.23-.08.07.23.34.08.21-.18-.2.04ZM74.28,204.42h-.33s-.06.14-.06.14c.11-.04.45.06.39-.14ZM76.83,204.45l.19.09.1-.32-.28.23ZM77.78,204.26c-.25,0-.24.2.01.15v-.15ZM75.59,204.82l-.09-.1-.12.09h.2Z"/> <path class="cls-1" d="M70.36,190.28l.07.14-.16-.04.02.21.3-.03.04-.13-.16-.06.07-.11.13.04-.04.11c.13.04.08-.1.12-.12.25-.08.3.14.45.19.06.02.12-.03.18,0,.01,0,.23.2.23.21.01.05-.05.16-.01.24l.25-.07c.14.24-.14.33-.11.53.16-.04.22-.09.36.02l-.08-.3c.42-.15.58.29.88.5,1.34,2.24-.36,4.73-2.78,4.82-.03,0-.03-.09-.07-.09-.77-.14-1.29-.1-2.02-.5-.62-.34-1.4-1.4-1.43-2.13s.1-1.39.52-1.99c.57-.83,1.89-1.45,2.87-1.45.15,0,.25.11.38.03ZM70.66,190.66c-.19-.02-.19.15-.28.26h.24s.04-.26.04-.26ZM70.26,190.75c-.1-.06-.32.24-.28.28l.31.02c.03-.12.03-.2-.03-.31ZM71.54,191.19c-.05-.05-.07-.12-.16-.12-.21,0-.54.16-.78.07,0,.14.12.15.21.14l-.13.27c.19-.06.24.06.35.18l.26-.18c0,.13.05.11.16.09-.06-.18.14-.19.17-.36.02-.08-.05-.06-.08-.08ZM68.69,191.46h-.1s.01.16.01.16h.1s-.01-.16-.01-.16ZM70.81,191.9c-1.41-.72-3.83,1.38-1.91,2.53,1.32.79,3.6-.44,2.8-1.93-.16-.3-.63-.4-.54-.74-.11.07-.21.1-.33.03v.1ZM72.45,192.01c-.18-.03-.05.23-.23.23v.05c.15-.03.04.08.14.14l.26-.23-.17-.19ZM72.09,192.56l-.19.03-.05.15.21.03.03-.21ZM72.55,193.2l-.1.03.25.26.07-.11c-.16.04-.19-.17-.22-.19ZM72.58,193.51c-.18-.02-.26.28-.33.32s-.23-.06-.25.1l.15.03.06.06c-.05-.12.23-.1.34-.19l-.1-.04c-.05-.13.12-.11.13-.27Z"/> <path class="cls-1" d="M90.15,180.21c-.07-.05-.08-.09-.14-.14l.04.2c-.16-.1-.3-.39-.39-.58-.04-.09-.05-.29-.06-.31-.02-.03-.1-.01-.13-.07-.02-.04.03-.18-.02-.24-.05-.07-.15-.08-.21-.14-.14-.15-.05-.37-.12-.55l.36-.19.08.09-.09.11c.12-.01.31.02.34-.13l-.21-.09c.13,0,.45.06.22.16l.36.31c.22.19.25.65.35.81.04.06.14.07.19.12.24.27.37.76.5,1.1.07.2.11.35.17.53.18.52.41,1.06.51,1.55.02.08.06.48.02.51l-.21-.03.1-.06v-.1c-.1-.01-.18-.03-.17-.14l.14-.12-.4.09.12.2c-.15.04-.26.06-.28.23.26-.12.3-.03.51,0l-.04.16c.13,0,.13,0,.17-.12.05.17.22.12.24.13.01,0,0,.25,0,.26-.04.07-.17.01-.08.21l-.22.07c-.03.18.1.15.16.21.02.03.01.1.04.12.07.05.19-.1.16.26l-.14-.19-.06.19c.18.04.18.04.22.22-.24-.06-.15.04-.35.08,0-.06.02-.1.04-.16l-.29.13c0,.09.21.04.26.03,0,.07.02.14.02.21.17.02.2-.08.18-.22.42.05.3.42.33.72s.18.84.13,1.12c-.05.26-.01.15,0,.43,0,.17-.02.54-.15.64.28-.02.1.18.05.33l-.16-.14-.11.19h.3c.01.17,0,.46-.22.43l.12.17c-.24.14-.17.38.06.12-.1.32.26.75-.23.81v.15c-.15-.11-.28-.03-.45-.01,0,.16.1.13.21.09-.16.42.09.3.38.23,0,.2.09.54-.21.54.04-.13,0-.16-.07-.25h.2s-.27-.15-.27-.15v.16s-.18,0-.18,0c-.14.07-.15.24,0,.32.23.12.48-.21.51.4-.35,1.06-.62,2.16-1.15,3.15l-.16-.09c.08.2-.24.31-.26.35-.03.05.03.34-.16.03l-.1.06c-.01.09.08.15.1.21.03.13.1.64.02.73-.01.02-.21.13-.26.25-.05.11.03.36-.15.47l-.18-.09c.16.3-.08.58-.35.65l.11.07c-.06.18-.16.34-.26.49-.08.12-.65.9-.71.91-.04,0-.11-.11-.13-.08.14.22-.17.47-.32.63-.15.15-.17.17-.31.33-.05.06-.16.07-.18.11s.01.13,0,.14c-.01.02-.24-.1-.25.07l.16.04c-.16.05-.3.18-.42.28-.25.21-.37.45-.59.64-.1.09-.4.27-.52.2.02.22-.1.18-.17.26-.1.1-.38.4-.48.45-.36.21-.67.46-1.01.71-.31.23-.64.37-.9.58-.17.13-.34.22-.56.15,0,0,.04.07.03.1-.06.12-.92.36-1.07.51-.24-.18.19-.42.22-.64-.2.05-.21-.21-.42-.2l.21-.1c.07.18.12.03.18.05.01,0,.05.14.17.08l-.08.27.55-.12.06-.5-.16-.12c.12-.05.32-.3.39-.34.48-.27.92-.56,1.38-.82.19-.11.47-.46.71-.54l.28.17.03-.1.23.04s-.04.12-.04.16l-.06-.1h-.1s0,.15,0,.15l-.14.02.06.15-.17.02-.09-.1c.02.17-.17.13-.26.23-.04.06.11.21.2.19l-.14.17.2-.04-.07-.17c.17.02.19-.17.24-.2.09-.06.29-.07.39-.17.02-.05-.06-.12-.06-.14h.12s.02-.14.02-.14c-.12-.06-.25-.11-.28-.26-.09.03,0,.21-.16.22-.03,0-.1-.09-.09-.15.18.03.14-.11.21-.18.41-.38,1.01-.8,1.37-1.21.06-.07.07-.16.13-.22l.06.15c.09-.05.13-.25.14-.27.32-.52,1.04-1.24,1.47-1.87.05-.07-.07-.16.2-.16.01-.33.22-.39.49-.3l-.22-.14c.09-.08.03-.21.05-.26.03-.05.11-.07.14-.12.13-.23.26-.63.56-.67l.1.09.12-.06c-.07.33.27.22.27.1,0-.07-.07-.14-.07-.19,0-.04.16-.01.09-.14l-.2.07-.02-.17.09-.09-.21-.03-.09.11c0-.06-.01-.11,0-.17.02-.12.23-.79.28-.88.17-.28.13-.17.26-.52s.11-.56.55-.55l-.33-.02-.03-.1s.08,0,.09-.05c.06-.15.12-.39.17-.56.06-.19-.07-.42.33-.22l-.02-.26-.04.16c-.18-.05-.19-.24-.19-.4l.17.19c-.11-.35.04-.78.21-1.08l-.11-.04c.13-.36.06-.79.2-1.17l-.11-.12.52.14-.2.04c-.04.14.11.08.11.12,0,.11-.18.18,0,.29.09.01.14-.23.32-.13l.03-.26-.2.07-.04-.41-.22.07-.15-.19-.08.27.05-.58.16.04-.03-.36.19-.1c-.08-.13-.14-.13-.23-.26l.22-.17.18.08c.01-.32-.4-.2-.4.09-.16-.26.09-.14-.01-.37l.18-.07c-.07-.17-.21.07-.24-.13-.02-.14.12-.19.1-.32l-.15.06.07-.13-.13-1.16.16.04c.03-.14-.16-.11-.17-.17,0-.05.04-.12.02-.19-.04-.22-.02-.16-.03-.32,0-.13-.07-.33-.12-.46l.09-.06c-.27-.26-.24-.77-.32-1.14-.05-.26-.05-.28-.08-.54,0-.03-.09-.02-.13-.08-.04-.09-.17-.49-.13-.55h.11c.17-.1-.21-.18-.26-.25-.01-.02-.12-.32-.15-.39-.11-.28-.13-.6-.19-.8-.02-.06-.12-.04-.15-.11-.05-.1-.04-.29-.13-.39,0-.04.09-.02.1-.03-.05.06.12.2.16.14s-.12-.2-.16-.14c0-.01-.01-.07,0-.1.1.07.22.13.33.2.04.02.12,0,.14.03.05.05-.03.33.19.29-.08-.23-.16-.28-.04-.51l-.24-.08-.05.11h-.17c.09-.15.1-.35.06-.54-.02-.09-.09-.07-.1-.08-.02-.05.06-.16-.09-.22-.24-.1-.08.41.03.41-.1.1-.05.26-.07.4ZM89.75,178.58l-.23-.03-.06.21c.09,0,.15-.05.22-.09.04-.02.11.05.07-.09ZM89.9,178.57c-.23-.02-.01.22.06.15l-.06-.15ZM89.83,178.89l-.2-.04c-.01.13.12.13.19.19v-.15ZM89.71,179.21c.01.13.31.08.3,0,0-.11-.24-.03-.3,0ZM90.48,179.74s-.03-.05-.03-.08h-.05s.01.13.01.13l.15.07v-.1s-.07,0-.09-.02ZM90.68,179.95c-.23-.02-.01.22.06.15l-.06-.15ZM90.76,180.78c-.13,0-.16.1-.13.22h.1s.03-.22.03-.22ZM91.23,181.56s.1-.2-.05-.25v.21c-.2-.17-.23,0-.25.2l.11.05c-.26.18-.19.5.07.25.14-.13.06-.26.39-.22-.06-.04-.09-.19-.1-.2-.07-.06-.17-.02-.18-.03ZM91.55,182.26c-.09.07-.35-.06-.29.13l.29-.13ZM91.63,182.62l-.12-.2.07.2-.15.06.31.03v-.15s-.11.06-.11.06ZM92.28,185.42l-.24.1c.11.05.17.07.17.22l.07-.32ZM91.94,185.72c-.23-.14-.15.32.13.24.02-.03-.11-.22-.13-.24ZM92.17,187.19l.02.26h.1s-.02-.27-.02-.27h-.1ZM92.18,187.87l-.25.02c-.06.03.24.17.25-.02ZM91.85,191.07c-.17-.03-.24-.03-.38.08-.04.03-.1-.02-.06.11l.36.07.08-.27ZM91.6,191.88c-.22-.11-.31.47.08.29l-.05-.09.09-.02-.13-.19ZM91.22,192.11c-.25,0-.24.2.01.15v-.15ZM91.15,192.48h-.07s-.11.17-.11.17c.09,0,.15,0,.19-.1v-.08ZM91.37,192.62h-.07s-.11.17-.11.17c.09,0,.15,0,.19-.1v-.08ZM90.98,193.43l-.14-.14-.07.08v.08s.21-.02.21-.02ZM91.05,193.58l-.21-.03c0,.13.1.17.21.14v-.1ZM89.32,197.11s.14-.31.13-.32c-.18-.02-.29.5-.13.32ZM88.92,197.42c-.12-.05-.24.08-.13.13h.31c0-.09-.08-.03-.14-.06-.02-.01-.02-.06-.03-.07ZM87.47,199.25c-.07-.07-.42.07-.44.1-.01.02-.06.44-.04.47.05.06.12.04.18.03l-.05-.2.35-.39ZM86.19,200.4l-.16-.09-.08.27.24-.18ZM84.82,201.56c-.28-.38-.43.32-.74.01-.43.65.21.49.52.16.07.19.24.09.32-.06l-.1.04c-.12-.03-.18-.16-.01-.16ZM83.78,201.91l-.21-.03.14.14h.07s0-.11,0-.11ZM83.47,202.34c.16.04.3,0,.38-.15-.14-.08-.49-.33-.51,0,0,.04.12.15.13.15Z"/> <path class="cls-1" d="M67.04,189.34c-.53.28-1.21.43-1.79.68-.48.21-.94.57-1.38.78-.14.07-.39.11-.55.1-.17-.01-1.04-.29-1.24-.37-.3-.11-.79-.32-.99-.56-.28-.33-.4-.62.05-.85,1.11-.19,2.26-.24,3.36-.46,2.2-.43,4.79-1.04,6.91-1.72.55-.18.57-.27,1.01-.51.63-.34,1.64-.28,2.29,0,.7.31.74,1.45-.04,1.63-.31.07-.78.08-1.11.09-.55.02-1.02-.06-1.56.06-.12.03-.27.14-.31.15-.06,0-.19-.07-.36-.05-1.28.16-2.79.65-4.03,1.02-.1.03-.25,0-.27,0ZM73.33,186.84c-.22-.04-.11.11-.19.2-.06.06-.22.09-.28.17-.04.05-.02.13-.05.17-.05.09-.21-.03-.14.2l.26-.23.11.09c.21-.1-.07-.26.08-.32.21-.09.17.24.16.35.1-.06.06-.2.24-.18,0-.09-.1-.03-.16-.06-.12-.07-.13-.29-.03-.39ZM71.49,187.32c-.23.03-.19.33-.26.49.25-.1.24.06.31.1.2.11.23-.33.49-.28-.11-.32-.3-.31-.54-.11l-.08-.09.09-.11ZM70.33,187.52l-.1.02.07.36.1-.02-.07-.36ZM71.16,187.71l-.21-.03.07.2.14-.17ZM69.76,187.89c-.13,0-.16.1-.13.22l.13-.22ZM67.07,188.59l-.17-.19.02.26.15-.07ZM66.67,188.73s-.04-.13-.09-.15l-.12.06c0,.09.18.12.21.08Z"/> <path class="cls-1" d="M67.93,180.49c.34.14,1.15.58,1.38.85.29.33.34.65.12,1.05-.11.2-.4.35-.35.63.35.06.7.11,1.05.11.67,0,1.46-.18,2.09.08.45.2,1.03,1.21.68,1.67-.45.6-1.05.21-1.57.04-.56-.19-.98-.38-1.52-.61-.17-.07-.36-.11-.51-.16-.3-.1-.6-.2-.88-.34-.12.16-.27.27-.4.41-.29.29-1.13,1.36-1.44,1.53-.1.06-.23.03-.35.08-.18.08-.56.42-.81.55-.36.19-1.23.58-1.61.68-.24.06-.53.03-.78.05l-.1-.26c0-.1,1.06-.62,1.25-.76.96-.72,2.18-2.25,2.76-3.3.15-.27.35-.67.21-.99-.01-.03-.07-.02-.09-.05-.03-.04-.04-.12-.08-.15-.05-.04-.18-.05-.28-.14-.38-.32-.33-.9.15-1.07.38-.14.74-.05,1.1.1ZM67.66,183.61l-.37-.17c-.06.22.05.25.21.34v-.12s.16-.05.16-.05ZM67.19,184.11h-.15s.14.16.14.16v-.16ZM70.5,184.08c-.09,0-.16.07-.14.17l.16.04-.02-.21ZM67.2,184.79l-.07-.2c-.24.08-.16.23.07.2ZM66,185c0-.08-.03-.11-.09-.15l-.11.22.2-.07ZM66.13,185.35c-.07-.06-.2.15-.13.22s.2-.15.13-.22Z"/> <path class="cls-1" d="M62.65,196.72s.1-.01.15.03c.1.09.14.35.29.43l-.09.09c.11,0,.27.05.34.13.12.13.4.68.44.71.1.09.39.14.44.35l-.2.02.12.2c.31-.32.34.13.44.21.07.05.4.16.49.23.08.06.1.2.17.28.55.58,2.46,1.69,3.2,2.01.23.1.56.09.58.11.01.02,0,.1.02.14.05.05.38.11.44.15.03.02.05.1.11.12.78.39,1.61.59,2.52.76,1.76.32,3.5.43,5.31.32.34-.02.66-.26.95.12-.32-.04-.49.22-.8.12l-.06-.15c.1.18-.29.25-.41.22-.12-.02-.27-.25-.35-.16-.09.11.23.1.07.18-.12.06-.73.13-.87.1-.05-.01-.05-.1-.07-.09-.14.03-.29.29-.34-.07-.18.35-.36.18-.67.16s-.46.17-.63-.2h-.07c.06.08-.31.2-.36.2-.1,0-.15-.11-.23-.13-.56-.13-1.29-.07-1.95-.25-.16-.05-.36-.07-.35-.28l-.16.16c-.19-.15-.43-.11-.6-.16-2.13-.64-4.68-2.14-6.25-3.73-.08-.08-.18,0-.09-.2-.2,0-.41-.28-.56-.43-.51-.53-1.21-1.36-1.63-2.01-.11-.17-.16-.5-.17-.52-.04-.04-.13,0-.19-.07-.1-.11-.12-.38-.24-.49.37-.3-.09-.16-.15-.22-.05-.05-.29-.44-.32-.52-.06-.13.24-.05.24-.2l-.21.07c-.07-.01-.22-.3-.22-.36,0-.02.17-.06.09-.19l-.19-.03c.03-.24-.13-.27-.19-.45-.03-.08.01-.17,0-.2-.02-.04-.31-.19-.12-.36-.18.04-.1-.22-.13-.35h.26s.07.16.08.2c.05.16.16.36.26.52.32.53.55,1.17.86,1.74.13.24.41.19.56.58.07.18.39,1.09.49,1.19Z"/> <path class="cls-1" d="M71.34,172.06s-.06.24-.08.29c-.12.18-.66.32-.88.27l.08-.19c-.25-.09-.14.37-.17.4-.24-.05-.35.16-.52.2-.12.03-.26.01-.39.05-.19.05-.41.32-.44.33-.04,0-.11-.08-.19-.05-.08.02-.37.22-.47.26-.14.06-.41.1-.52.16-.06.03,0,.12-.05.16-.2.14-.6.28-.83.43-.94.6-1.81,1.3-2.63,2.04-.56.5-1.09,1.01-1.55,1.6-.13.17-.19.42-.33.57-.11.13-.29.17-.38.34-.09.16-.14.45-.22.62-.77,1.56-1.31,2.88-1.66,4.59-.08.36-.03.45-.06.75,0,.02-.14.11-.17.25-.05.25.06.39.06.5,0,.03-.16.42-.18.55-.02.13.03.38.02.44-.01.06-.11.05-.13.13-.03.1.07.45-.11.58l.11.09-.28.2c-.23-.3-.07-.72-.06-1.07,0-.29-.02-.56-.09-.82-.12-.42.13-.46.22-.75.11-.36.16-1.13.3-1.45.04-.09.36-.29.07-.38.04-.05.08-.1.1-.15.36-1.19.72-2.26,1.38-3.3.16-.25.22-.5.41-.79.04-.06.32-.45.34-.47.06-.04.13-.04.2-.04-.12-.22-.02-.17,0-.23.03-.05.02-.14.06-.17.07-.06.31-.02.32-.18,0-.07-.12-.2.1-.27.12-.04.09.2.24-.13l-.11-.04c.02-.14.14-.13.17-.16,1.83-2.16,3.23-3.12,5.76-4.35.69-.33,1.06-.39,1.79-.56.24-.06.45-.33.77-.22Z"/> <path class="cls-1" d="M72.79,170.58l-.18-.04c.02.09-.21.14-.22.13-.02-.02,0-.19-.17-.22.04-.05.07-.11.13-.13.24-.1.84-.06,1.15-.11.48-.09.7-.24,1.24-.2.4.03.8,0,1.2.02.35.02.76.12,1.17.18.92.12,2.23.33,3.12.64.15.05.2.21.28.25.14.06.19-.05.23-.05.09,0,.37.17.42.25.02.03,0,.28.11-.01h.09c.08.06.64.16.56.31l-.46-.06.08.19c.11-.02.28.03.37.01.16-.04.1-.16.4-.06.27.09.23.24.32.3.05.03.14-.05.25-.03.05.01.88.48.93.52.09.07.09.18.1.19.04.03.15-.02.21-.01.05,0,.09.16.2.14.05.2-.25.09-.33.03l-.1.32c-.07.01-.13-.24-.13-.27,0-.06.15-.07.14-.15l-.25.05-.13-.32c-.25-.07-.22.09-.29.15-.05.05-.19-.04-.19.09h.25c-.14.32-.21.43-.45.1l.14-.14-.2.04v.13c-.05.05-.22-.09-.21-.19l.21.03.02-.37s.24.17.31.05c-.25-.19-.53-.25-.82-.37-.14.05.03.41-.12.37-.19-.05,0-.12,0-.14.12-.69-.29-.54-.41-.08-.1.02-.02-.11-.09-.15-.03-.02-.21-.04-.23-.03-.09.11.15.17.12.2l-.25.07.03-.26-.45.04.04-.16c-.31.12-.59.06-.75-.23-.27.16-.5-.06-.76-.11-.34-.08-.71-.1-1.07-.18-.17-.04-.46.04-.42-.2l-.06.16c-.3-.14-.66-.11-1-.15-.71-.08-1.53-.21-2.26-.18v-.05s-.31.03-.31.03v.05c-.13,0-.52.1-.57.09-.08-.01-.14-.07-.35-.08-.07,0-.18-.07-.23-.06-.03,0-.19.42-.42.17l.09-.14-.18-.04c-.13.46-.54.17-.81.44-.15-.17.54-.52.63-.63l.09.18.2-.05-.05-.09.12-.07-.04-.1c.14-.05.08.11.15.15.17.08.38-.13.35-.27s-.4.06-.51.02v.1ZM77.37,170.64s.05-.15-.01-.18c-.36-.17-.16.34.01.18ZM80.47,171.2h-.1s-.03.22-.03.22h.15s-.02-.22-.02-.22Z"/> <path class="cls-1" d="M74.6,170.94v.05s-.3.03-.3.03v-.05c.1,0,.2-.02.3-.03Z"/> <path class="cls-1" d="M89.06,194.74c-.01.12.13.18.1.3-.1.43-.58.92-.74,1.33-.88,1.23-1.88,2.35-3.01,3.33-.21.09-.45.38-.62.47-.23.13-.2-.07-.23-.06-.11.09-.03.15,0,.26l-.21-.03v.16c-.1-.2-.19-.1-.08.06l-.1-.04c-.03.18-.12.23-.29.23l.06.1-.91.49c-.28-.07-.09.06-.19.13-.14.1-.41.1-.54.24-.1.03-.21-.13-.19-.23.24-.12.46-.31.7-.48.37-.27.85-.66,1.33-.82.12-.04.24,0,.35-.05l-.11-.09c.18.03.14-.12.21-.18.1-.09.26-.2.38-.3.79-.66,1.64-1.43,2.31-2.24.09-.11.23-.45.35-.54.07-.06.16,0,.17-.01.04-.04.38-.77.49-.93.17-.26.42-.48.57-.77l.06.1.15-.12-.1-.23.09-.09Z"/> <path class="cls-1" d="M79.46,172.26c.06.03.17-.02.26,0,.19.05.87.23,1,.31.03.02.11.14.1.15-.34.19-.37.06-.66-.02-.45-.12-.91-.22-1.35-.36l-.06-.12.2-.02-.09-.15-.21.23-.09-.14c-.44.17-.96-.09-1.38-.14-.73-.08-1.55-.07-2.26-.1-.29-.01-.54-.07-.83,0l.04-.11c-.21.11-.27-.08-.29-.08-.09,0-.22.21-.35.23-.06,0-.11-.06-.15-.05-.36.03-.74.13-1.05.12-.04,0-.03-.09-.04-.1h-.1c-.14.39-.66.64-.51,0l.13.04c.05-.21.25-.09.4-.11.69-.12,1.43-.31,2.16-.33,1.66-.03,3.64.04,5.14.73Z"/> <path class="cls-1" d="M88.12,178.47l.18-.02c.07.1.09.22.16.32.15.22.33.47.48.72.53.91.99,1.87,1.34,2.87l-.08.18.11.02c-.08.24.02.15.06.21.15.23.1.33.15.54.14.51.29,1.02.37,1.52.01.1.07.52.06.57,0,.01-.28.16,0,.11.1.34.05.67.08,1l-.16.13c-.17-.12-.01-.35-.02-.49-.02-.19-.18-.66-.23-.91-.07-.35-.08-.43-.19-.79-.02-.08-.09-.37.04-.32l-.17-.17.15-.04-.11-.07.09-.09-.21-.07c-.06-.15-.04-.43-.07-.56-.02-.06-.1-.1-.12-.19-.02-.08,0-.27-.06-.39l.1.02-.08-.28-.14.17c0-.17-.2-.41,0-.49-.21-.11-.43-.38-.41-.63,0-.01.18-.1.09-.2-.1-.11-.07.14-.14.12-.06-.21.15-.11.05-.32-.07-.15-.1-.14-.24-.08.04-.19-.2-.33-.2-.48,0-.02.17-.06.09-.19-.3.16-.15-.18-.17-.19-.01,0-.1.03-.14,0-.03-.02-.05-.18-.13-.21l.1-.03.03-.21-.25.02c-.11-.19-.08-.37-.06-.58-.03-.08-.15-.05-.19-.08-.12-.1-.13-.12-.28-.23,0,0,.02-.08,0-.1-.05-.06-.17,0-.14-.14l.15-.06c-.27.04-.22-.09-.32-.2-.14-.16-.39-.31-.3-.52h-.15s.01-.4.12-.34c.22.22.38.49.57.73.15.19.27.08.14.43Z"/> <path class="cls-1" d="M90.64,191.23l-.16-.09c-.02.14.07.26.08.38.01.14-.33,1.2-.42,1.36-.04.07-.09.11-.17.12l.11.07c-.05.22-.19.42-.27.63-.04.11-.02.24-.05.32s-.26.19-.33.28l-.12-.14.14-.12-.15-.04s.22-.18.22-.19c.03-.12-.08-.25-.06-.29,0-.02.14-.08.21-.18.15-.25.11-.55.26-.78.03-.05.13-.07.14-.09,0-.02-.03-.25.01-.4.02-.06.09-.06.09-.1.02-.09.04-.57.06-.6l.16.04-.1-.22.18-.88c.06-.11.32-.09.37.05l-.21.88Z"/> <path class="cls-1" d="M59.73,187.79c-.03.06.03.28.02.3-.02.03-.13.05-.13.1,0,.06.09.13.1.2.01.08-.08.2-.05.32.01.06.08.1.09.15.02.1-.16.48-.14.5l.16.09-.15.04.04.38h-.15s-.11-.57-.11-.57l.04-.11.1.02c.02-.14-.04-.07-.11-.12l.08-.24-.16-.04c.15,0,.2-.09.23-.23l-.24.12.09-.14c-.18-.06-.14-.37-.15-.55l.44-.23Z"/> <path class="cls-1" d="M88.43,176.94s-.03.07.02.12c.16.16.71.35.4.54.16.12.18.18-.03.19l-.06.21-.05-.14h-.14c.08-.21-.11-.28-.14-.33-.03-.06-.01-.13-.03-.15-.09-.13-.3-.07-.34-.17l-.02-.22c.09-.04.31-.09.39-.03Z"/> <path class="cls-1" d="M91,189.48l-.2.02c0,.12.15-.05.16.12,0,.03-.11.49-.13.51-.16.15-.22.03-.25-.14l.15-.06-.2.02c.15-.18.09-1.17.23-1.21.36.08.22.49.24.76ZM90.93,189.23c-.31,0-.22.33,0,.08v-.08Z"/> <path class="cls-1" d="M59.82,190.42h.08c-.06.21.06.14.07.19.06.18-.02.44.01.55.02.09.22.21.17.38l-.14-.09-.19.07-.11-.35.2-.04c-.1-.06-.09-.12-.07-.23l-.2.02-.09-.58.06-.07.13.03.05-.32c.21.1-.03.37.03.45Z"/> <path class="cls-1" d="M86.37,176.21s.11,0,.04.12h.15c-.07.52.31.37.4.45.06.05.07.21.22.24l-.09.16.26.05c-.41.24-.36-.26-.68-.25l.03-.21-.21-.04.04-.11c-.26.04-.21-.08-.29-.16-.14-.15-.21-.12-.06-.37.1-.03.13.06.18.12Z"/> <path class="cls-1" d="M84.24,173.62h-.09c.06-.23-.22-.38.02-.61l.8.19c.02.14-.07.18-.19.17l-.04-.15c-.14,0-.19.19-.23.21-.08.06-.31-.02-.28.19l.25-.02v.15s-.24.01-.24.01l-.02-.15Z"/> <path class="cls-1" d="M85.42,173.72v.15s.24-.07.24-.07c.06.11-.02.25.14.27l-.04.18-.34.07-.07-.23c-.15-.03-.08.13-.19.17v-.16c-.07-.04-.15,0-.13-.14.02-.03.21-.08.25-.11.05-.04,0-.17.14-.14Z"/> <path class="cls-1" d="M80.27,202.49c-.11.3-.61.35-.85.18,0,.13-.12.22-.24.23,0-.1-.06-.31.04-.37.13-.07.13.09.17.09.23.02.46-.11.62-.26l.25.13Z"/> <path class="cls-1" d="M60.31,192.21l-.1-.04s.14.21-.03.26c0-.13-.28-.42-.28-.48-.06-.47.47-.08.42.26Z"/> <path class="cls-1" d="M59.08,190.91c.08.06-.07.37-.09.45-.02.11.12.22-.2.3l.04-.18-.11-.05c0-.19.13-.26.21-.37,0-.01.02-.27.15-.15Z"/> <path class="cls-1" d="M79.88,203.37s.27.17.23.22c-.26-.11-.25.24-.51.25l-.2-.19c0-.15.29-.06.3-.08l.03-.19s.09-.04.14-.02Z"/> <path class="cls-1" d="M87.27,175.74c-.03.2.18.37.36.29l.04.14c-.1.02-.15-.06-.24-.08-.28-.06-.5.01-.57-.42l.2.19.21-.12Z"/> <path class="cls-1" d="M91.07,186.83l.02.38c-.14.25-.26-.06-.11-.21h-.2s.29-.16.29-.16Z"/> <path class="cls-1" d="M83.1,173.8s.1,0,.14.03c.04.04.05.16.06.17.03.02.16-.12.23-.02l.05.31c-.21.05-.2-.09-.28-.19-.05-.07-.15,0-.06-.19l-.3.08.09-.14-.17-.17c.17-.06.16.07.23.12Z"/> <path class="cls-1" d="M87.6,176.28c.09,0,.29.41.15.5l-.25-.32.1-.18Z"/> <path class="cls-1" d="M83.93,174.27l.03.08h.17s.05.25.05.25c-.06.06-.63-.24-.24-.33Z"/> <polygon class="cls-1" points="63.41 201.02 63.04 200.82 63.12 200.53 63.41 201.02"/> <path class="cls-1" d="M86.05,174.6c.1.11-.28.46-.24.13h-.2c.06-.19.3.02.44-.13Z"/> <path class="cls-1" d="M78.98,202.86c.04.21-.27.17-.39.14.05-.17.27-.12.39-.14Z"/> <polygon class="cls-1" points="71.58 188.97 71.22 188.93 71.43 188.73 71.58 188.97"/> <path class="cls-1" d="M84.88,174.03c-.1.02-.03-.12-.08-.19-.02-.02-.13.03-.1-.11l.24-.18-.06.47Z"/> <path class="cls-1" d="M91.03,187.5s.02.07,0,.09l-.24.03-.03-.31.27.18-.06-.15h.1s.06.12.06.12c-.02.04-.09.02-.1.03Z"/> <polygon class="cls-1" points="85.99 175.07 85.97 174.86 86.24 174.97 85.99 175.07"/> <polygon class="cls-1" points="81.39 201.92 81.64 201.89 81.66 202.05 81.4 202.07 81.39 201.92"/> <path class="cls-1" d="M81.41,173.19l-.26-.08c.01-.29.24-.13.26.08Z"/> <polygon class="cls-1" points="58.81 190.16 58.77 190.26 58.57 190.28 58.59 190.12 58.81 190.16"/> <polygon class="cls-1" points="91.03 188.13 91.06 188.38 90.79 188.25 91.03 188.13"/> <polygon class="cls-1" points="90.85 188.35 90.95 188.52 90.83 188.67 90.86 188.51 90.71 188.49 90.85 188.35"/> <polygon class="cls-1" points="89.16 194.68 89.3 194.57 89.2 194.83 89.1 194.61 89.16 194.68"/> <path class="cls-1" d="M82.19,173.43l.25-.02-.06.15c-.17.03-.18-.12-.19-.13,0,0-.07.02-.11-.03-.03-.04-.14-.24-.12-.26.17-.06.21.28.23.29Z"/> <path class="cls-1" d="M86.5,174.45l-.2.07-.02-.26c.08-.04.26.12.22.19Z"/> <path class="cls-1" d="M57.5,187.94c.15,0,.15.35.06.36-.12,0-.02-.28-.06-.36Z"/> <polygon class="cls-1" points="92.12 190.11 92.35 189.83 92.3 190.09 92.12 190.11"/> <path class="cls-1" d="M80.82,202.38l-.21-.03v-.08s.06-.08.06-.08c.12,0,.15.09.14.19Z"/> <path class="cls-1" d="M59.24,191.52s-.04.31-.12.32c-.02-.12-.06-.32.12-.32Z"/> <polygon class="cls-1" points="90.66 194.78 90.77 194.81 90.7 195.09 90.59 195.07 90.66 194.78"/> <path class="cls-1" d="M87.05,175.55l-.25.02c0-.22.16-.19.25-.02Z"/> <path class="cls-1" d="M88.12,176.13l-.26-.03v-.05s.16-.06.16-.06c.07.03.1.07.09.14Z"/> <polygon class="cls-1" points="58.97 190.25 58.99 190.45 58.84 190.47 58.87 190.26 58.97 190.25"/> <path class="cls-1" d="M81.32,202.86l.16.12c-.12.17-.22.06-.16-.12Z"/> <polygon class="cls-1" points="87.73 175.8 87.63 175.81 87.62 175.6 87.69 175.6 87.77 175.67 87.73 175.8"/> <path class="cls-1" d="M81.47,202.85l.19-.12c.02.09.02.15-.06.21l-.13-.09Z"/> <polygon class="cls-1" points="83.17 172.98 83.37 172.97 83.38 173.07 83.18 173.09 83.17 172.98"/> <path class="cls-1" d="M82.1,172.35v.1s-.06,0-.06,0c-.06-.07-.2-.06-.19-.14l.26.03Z"/> <path class="cls-1" d="M59.38,191.98l-.16-.04v-.08s.06-.08.06-.08c.08.05.1.1.09.2Z"/> <path class="cls-1" d="M85.57,175.47c-.02.1-.1.13-.19.12v-.1s.19-.02.19-.02Z"/> <polygon class="cls-1" points="82.55 202.39 82.56 202.49 82.41 202.5 82.39 202.35 82.55 202.39"/> <polygon class="cls-1" points="87.43 175.25 87.44 175.36 87.29 175.42 87.28 175.27 87.43 175.25"/> <path class="cls-1" d="M57.72,188.69c-.02.07-.14-.17-.12-.25.12.02.12.15.12.25Z"/> <polygon class="cls-1" points="89.13 177.23 89.2 177.43 89.03 177.32 89.03 177.24 89.13 177.23"/> <path class="cls-1" d="M90.96,187.87c-.02.1-.1.13-.19.12v-.1s.19-.02.19-.02Z"/> <path class="cls-1" d="M87.04,174.87l.06.15c-.08.07-.29-.17-.06-.15Z"/> <path class="cls-1" d="M86.12,174.18c-.09-.03-.18-.1-.17-.19.09.03.18.1.17.19Z"/> <path class="cls-1" d="M84.97,173.86c-.02-.09.05-.18.13-.22.02.09-.05.18-.13.22Z"/> <polygon class="cls-1" points="82.08 172.14 81.87 172.14 81.99 172.05 82.08 172.14"/> <polygon class="cls-1" points="87 175.13 87.14 175.33 87.06 175.38 86.92 175.19 87 175.13"/> </g></svg>');
        $('#log > div > button').css('color', '#faf6f5');
        $('#log > div > button:nth-of-type(1) > img, #log > div > button:nth-of-type(4) > img').css('filter', 'brightness(0) saturate(100%) invert(99%) sepia(4%) saturate(8%) hue-rotate(352deg) brightness(113%) contrast(93%)');

        $('#ticketText').html(`
            <p>${comp[0]} ${round}</p>    
            <p>${home[0]} ${homeScore}:${awayScore} ${away[0]}</p>    
            <p>${y}.${m}.${d}.(${dayName}) ${t}</p>    
            <p></p>
            <p>${safeComment}</p>    
        `)

        if (seat[0] == '') $('#ticketText > p:nth-of-type(4)').text(stadium || '');
        else if (seat[1] == '') $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역`);
        else if (seat[2] == '') $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역 ${seat[1]}열`);
        else $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역 ${seat[1]}열 ${seat[2]}`);
    } else if (style == 3) {
        $('#log > svg').remove();
        $('#log > img').attr('src', './files/티켓 3.svg');
        $('#log').append('<svg id="style3" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 220"><foreignObject x="10" y="10" width="80" height="200"> <div xmlns="http://www.w3.org/1999/xhtml" id="ticketText"></div></foreignObject> <g id="stamp"> <path class="cls-1" d="M46.99,171.35l-.09.07s.08,0,.11.03c.03.03.13.71.15.82.2,1.24.35,2.49.52,3.74.03.22.21.67.16.87-.02.08.02.09-.1.08l-.07-.2-.03.24.16.04c.07.65-.04,1.27-.12,1.9-.02.16-.08.41-.08.46-.04.34-.02.69-.11,1.09-.02.1-.21.67-.27.67l-.39-.12c-.03-.5,0-1-.13-1.49l.1-.03-.06-.13-.09.11c-.11-.2-.05-.36-.05-.54,0-.02-.08-.01-.1-.05-.29-.87-.5-2.03-.67-2.94-.05-.28.17-.24,0-.39l-1.39.67c-.18.1-.7,0-.83.05-.07.03-.33.27-.44.29l-.03-.1h-.1c.02.17-.34.21-.47.24-.98.29-2.92.83-3.69,1.51-.11.09-.1.24-.28.29-.16.05-.75-.2-.88-.32-.04-.04-.37-.49-.39-.54-.1-.2-.13-.42-.21-.63,0-.31.22-.54.29-.78.13-.45.12-1.77-.23-2.11-.11-.11-.26-.12-.28-.14-.03-.03-.01-.13-.02-.14,0,0-.09.06-.2.05-.26-.03-.68-.3-.61-.62.02-.08.12-.1.16-.16.04-.07.04-.16.1-.22.22-.22.87-.31,1.19-.36.79-.12,2.18-.41,2.87-.84.3-.18.1-.16.08-.29-.01-.06.06-.17.05-.26,0-.11-.1-.25-.1-.36,0-.07.08-.16.06-.18,0,0-.07.01-.09-.02-.1-.21.02-.54-.16-.74-.06-.01-.59.06-.67.09-.09.03-.49.25-.62.33-.26.14-.55.41-.81.5-.58.21-1.89-.2-2.34-.63-.48-.45-.01-.61.4-.7,1.29-.29,2.68-.28,3.88-1.02.14-.08.13-.21.32-.25.21-.05.48-.05.68.03.06.03.07.09.11.11.28.14,1.07.38,1.18.66.18.48-.01.51-.14.86-.14.37-.01.86-.29,1.09l.11.04c0,.16-.11.45-.09.59.01.15.21.14.31.22.13.1.38.43.4.59.07.57-.73.68-1.13.79-.15.04-.41.08-.62.14-.68.19-1.35.41-2.03.57.13.19.04.43.07.58s.29.51.04.63c.22.24.1.64.18.94.09-.06.15.03.25,0,.12-.02.23-.13.33-.15,1.14-.31,2.28-.63,3.43-.94.62-.17,1.4-.4,2.01-.65.04-.01.17-.28.37-.24-.05-.38-.09-.77-.15-1.15-.15-.92-.38-1.88-.49-2.82-.02-.18-.21-.48,0-.57-.11-.1-.29-.5-.1-.56-.08-.08-.23-.73-.2-.82s.18-.07.11-.24l-.14.12c-.02-.26-.04-.53-.14-.77-.17-.41-1.19-1.13-1.58-1.38-.15-.1-.33-.08-.42-.29l.09-.04c-.2-.54.65-.55,1.01-.55.41,0,1.02.19,1.45.28.37.08,1.1.4,1.23.78l.19,1.77c.33.78.31,1.75.46,2.57.04.21.17.43.2.67,0,.07-.08.16-.02.27ZM45.43,166.1l-.26-.03.14.14.11-.11ZM45.18,166.18l-.29.1c.13.07.19.11.23.26l.25-.02-.18-.35ZM44.93,166.82h-.07c-.08.08-.13.16-.1.28.11.04.22-.24.18-.28ZM37.58,169.39h-.15s.14.16.14.16v-.16ZM38.66,169.51s.06.15.09.15c.14-.01-.02-.23-.09-.15ZM45.12,168.98v.26s.08,0,.08,0v-.26s-.08,0-.08,0ZM45.72,169.45l-.04.2.1.02.04-.2-.1-.02ZM46.58,170.57l.09-.09-.09-.12v.21ZM41.15,171.31l-.14-.19-.11.19h.25ZM46.25,170.86l-.15-.08-.13.31.23-.03.04-.1c-.11-.08-.13-.1.01-.11ZM41.31,172.59c.05-.06-.12-.2-.16-.14s.12.2.16.14ZM45.89,172.55s.06.15.09.15c.14-.01-.02-.23-.09-.15ZM38,173.72l-.22-.19-.04.16.26.03ZM46.68,172.9l-.3.1c.09.13.19.08.31.1l-.02-.21ZM46.03,173.06l-.3.03v.05c.13,0,.27.09.3-.08ZM46.72,173.41c.16-.08.08-.22-.07-.2l.07.2ZM45.28,174.94c.09-.03.09-.16.16-.22.13-.13.42-.07.41-.29-.21.08-.4.17-.58.26l.02.25ZM44.4,175.38l-.17-.24.04.15-.2.07v.21s.2-.02.2-.02l-.11-.14.25-.02ZM42.25,175.78l-.2.07v.05s.21-.02.21-.02v-.1ZM44.02,175.63l-.14.09.12.22c-.16-.02-.27.04-.34.19.25.05.26-.18.49-.2l-.11-.04.09-.19-.12.04.02-.11ZM38.67,176.21c-.1-.02-.16-.02-.25.02v.05c.11,0,.23.07.25-.07ZM42.53,176.12l-.22-.19-.03.21.25-.02ZM38.54,176.42l-.09-.1-.12.09h.2ZM39.16,176.52l-.11-.07-.14.19.24-.13ZM40.54,176.56l.09-.14-.08-.07h-.07s.07.21.07.21ZM42.4,176.29v.08c.17.17.24-.02.19-.2l-.19.12ZM38.42,176.8c-.02-.28-.22-.27-.2.02l.2-.02ZM41.1,176.56l-.06-.18h-.2s.08.19.08.19h.19ZM46.4,176.19c0-.11.07-.23-.07-.25l.02.26h.05ZM46.99,178.9c-.09,0-.15.01-.19.09l.11.07.09-.16ZM47.08,179.93v-.08s-.11-.07-.11-.07l-.04.16h.15Z"/> <path class="cls-1" d="M31.81,158.63c-.21.03-.38.24-.58.3s-.1-.02-.29.09c-.31.19-.19-.19-.44,0l-.09-.1v.2c-.03.06-.52.2-.6.21-.01,0-.12-.15-.24-.13l-.04.16.21.03c-.33.05-.61.26-.9.4-.92.44-1.79.81-2.66,1.35-1.36.84-2.39,1.92-3.48,3.04-.04.04-.29.18-.3.19-.05.07.08.19-.2.16.08.18-.03.42-.24.35-.19.12.15.06,0,.3-.05.07-.02-.15-.16-.09l-.14.19.15-.04c0,.4-.72-.1-.47.41l-.15.04c-.05.18,0,.38-.05.56-.09.3-.33.56-.46.81-.85,1.7-1.54,3.62-1.73,5.53,0,.1-.09.18-.09.26,0,.1.16.46.14.48l-.14.02c.04.17-.1.32-.11.46-.04.4.07.99,0,1.38,0,.04-.1.04-.1.07,0,.07.1.18.08.27-.33-.04-.37.46-.02.31l-.09.21-.14.04c.07.18.16.12.31.1v.44s-.16.07-.16.07h.2s.01.16.01.16c-.24,0-.19.13.01.13l-.11.24-.09-.2c-.16.03-.19.23-.39.19l.04-.2.24-.08h-.2s.04-.14.04-.14l-.2.02.11.14c-.28.06.03.29-.19.43l-.08-.02c.17.27.18.93.62.75.07.05-.22.33-.28.31.03.14.05.24.18.31l.18.77c.05.07.53.15.43.34.21.05.12-.18.29-.18l-.03.28c.1,0,.12.2.13.3,0,.02-.18.16-.12.3l.12-.11.14.17h-.15s.02.19.02.19c-.11-.07-.28-.06-.32-.21l.09-.11c0-.12-.27-.17-.14-.38h-.2c-.19.25,0,.44.21.59l-.04.24.35-.03.02.21.09-.16.09.1.22-.08c-.06.28.2.31-.1.55l.16.14c-.06.1-.06.24-.09.33-.03.08-.29.22.09.22-.06-.13-.05-.17.05-.26.07.22.29.08.37.17.04.04.17.43.22.53.37.71.95,1.58,1.39,2.13.08.09.3.28.33.34.03.06-.02.13,0,.15,0,.01.21.1.29.19.27.29.51.68.82.94.08.07.19.05.24.11.09.11.11.22.28.4.92.97,2.2,1.86,3.36,2.51.15.08.56.38.59.39.91.42,2.03.86,2.98,1.14.8.24,1.69.34,2.53.44.3.04.79,0,1.09.09.04.01.05.1.07.1.08,0,.13-.1.2-.11.05,0,.3.09.36.09.46.02.86-.06,1.31-.1.22-.02.41.07.63-.05l-.04.16c.16-.01.06-.13.27-.17.44-.09.89-.07,1.3-.22l-.12.11c.06.31.24-.1.28-.13.05-.03.48-.17.51-.15,0,.17-.17.16-.18.18-.03.03.02.13,0,.19-.01.02-.26.15-.17.23s.08-.11.16-.12c.11-.02.23-.02.34.03v-.16c.21.17.78.07.78-.24l.1-.04c.03.35.34.15.58.21.14.13-.53.38-.62.4-.3.1-.68.1-.94.19-.21.07-.37.22-.64.27-.3.06-.64-.05-.92.09.08-.22-.13-.23-.3-.29-.06,0,.01.14-.02.2,0,.02-.34.22-.36.23-.16.06-.4-.09-.58.02l-.04-.2c-.14.37-.5.23-.8.25-.44.03-1.02.08-1.46.05-.33-.02-.65-.14-1.03-.17-1.11-.1-3.17-.53-4.21-.97-.23-.1-.32-.31-.6-.21l.06.1c-.27.08-.23-.23-.33-.31-.08-.06-.37-.08-.49-.15-.15-.08-.28-.28-.43-.33-.12-.04-.24-.01-.37-.07-.25-.11-.67-.52-.95-.61-.09-.03-.18.06-.27.06-.05,0-.05-.1-.1-.12-.19-.1-.34.06-.23-.37-.55.18-.34-.38-.4-.43-.01-.01-.1,0-.14-.02-.17-.11-.38-.33-.6-.36-.19-.03-.32.15-.46-.06l.25-.07c-.1-.13-.45-.12-.18-.22v-.07c-.17-.06-.3-.36-.39-.43-.07-.05-.28.11-.18-.19-.25-.08-.19-.31.04-.14,0-.22-.21-.1-.34-.13-.05-.01-.32-.06-.34-.07-.01-.01-.02-.25-.07-.34-.03-.07-.22-.13-.24-.28l-.05-.02-.06.11c-.29-.06-.18-.3-.23-.41-.03-.07-.31-.16-.23-.43l-.15.07c0-.22-.32-.36-.4-.47-.07-.1-.08-.28-.17-.4-.15-.2-.4-.23-.27-.61-.39.14-.27-.42-.29-.44-.01,0-.1.04-.16-.02-.05-.05-.08-.21-.13-.28-.43-.7-.69-1.47-1.07-2.24-.04-.08-.14-.12-.15-.16-.02-.07.11-.14.07-.25-.03-.1-.27-.19-.32-.3-.03-.08-.07-.47-.06-.55,0-.04.11-.04.1-.07-.05-.14-.21-.16-.28-.23-.13-.15-.08-.84-.19-1.08l.11.07c.06-.18-.11-.21-.11-.22,0-.11.07-.2,0-.36-.05-.13-.33-.19-.01-.27l-.22-.16.1-.04c-.07-.21-.27-.44,0-.57,0-.05-.08,0-.1-.04-.06-.16-.02-.71-.15-.93.2-.16-.06-.34-.06-.46,0-.1.14-.62.12-.73,0-.03-.09-.02-.11-.06-.06-.17.06-1.11.08-1.35.08-1,.19-1.84.43-2.83.3-1.25.74-2.35,1.27-3.54.17-.38.14-.44.38-.78.17-.23.21-.63.28-.88l.1.04c-.03-.31.07-.29.23-.44.05-.05,0-.14.13-.11l.06.1c-.08-.27.1-.21.16-.29.05-.06.08-.35.15-.47.07-.11.26-.22.38-.35.15-.17.28-.52.46-.66.1-.08.25-.1.32-.16s.07-.19.13-.27c.41-.53,1.13-1.3,1.71-1.59.08-.04.18-.01.25-.06.13-.1.08-.27.14-.33.16-.13.59-.47.77-.57.1-.06.48-.15.5-.17.02-.03,0-.13.04-.18.03-.02.4-.15.49-.2.8-.42,1.57-.78,2.34-1.14.94-.44,1.87-.55,2.9-.73.16-.03.5-.25.58-.02-.25.14-.25.37-.23.64ZM31.54,158.34c.03-.05-.04-.12-.09-.14-.08.17-.19.06-.3.08-.11.02-.18.19-.38.08l-.07.34c.16.17.23-.15.41.04l.11-.22.14.14c-.05-.21.15-.29.17-.33ZM30.29,158.62l-.18-.08-.11.05-.08.41.64-.21c.04-.18-.23-.03-.31-.08l.03-.1ZM29.78,158.62l-.19.09.26.11-.08-.19ZM29.14,158.87c-.14,0-.36.24-.15.27.1.01.19-.18.15-.27ZM29.48,159.2c.05-.06-.12-.2-.16-.14s.12.2.16.14ZM27.7,159.78c.06-.07-.15-.21-.21-.14s.15.21.21.14ZM27.3,159.92l-.33-.08c-.05.18-.34.1-.31.34.18-.06.24.08.38.12l.25-.38ZM26.04,160.69l-.03.13.16.04.03-.13-.16-.04ZM22.04,164.38c-.02-.2-.22-.19-.2.02l.2-.02ZM22.28,164.21l-.09.03.07.23.09-.03-.07-.23ZM21.92,164.76c-.09-.1-.08-.18-.1-.3-.35-.13-.04.43.1.3ZM21.71,164.67h-.1s.02.21.02.21c.1-.04.1-.12.08-.21ZM21.42,164.86c-.33.03-.41.41-.55.65-.12.2-.38.33-.3.62l.08-.21c.47.23.31.03.37-.19s.17-.36.28-.52c.06-.09-.01-.22.19-.19l-.07-.15ZM20.67,166.17h-.15c0,.12,0,.21.1.26.09-.07.07-.16.05-.26ZM19.07,171.24c.06-.09-.24-.27-.26-.11-.03.21.22.18.26.11ZM18.66,176.42l-.21-.14v.15s.21-.02.21-.02ZM19.55,181.38s.05-.13-.04-.15c0,.13-.13.09-.17.12-.01.01.07.29.15.3l.03-.16.18-.07c0-.1-.1-.02-.15-.04ZM20.2,182.52c-.07-.14-.28-.11-.36,0,.12.03.23-.06.36,0ZM20.76,183.77h-.07c-.05.07-.14.13-.11.22l.19-.12v-.1ZM21.12,183.74l-.1.04.09.19.1-.04-.09-.19ZM30.67,191.35l-.3.05.31.1v-.15ZM33.01,191.93c.11-.24-.21-.26-.26-.11-.04.11.22.09.26.11ZM35.99,191.61s-.14.01-.17.07c-.06.11.05.21.05.28,0,.05-.19.07-.14.2l.25-.02c-.11-.12.14-.26.07-.32-.03-.03-.17.15-.15-.01.04-.03.13-.16.08-.19ZM38.69,191.68c-.04-.13.17-.17,0-.26l-.19.17-.23-.08.07.23.34.08.21-.18-.2.04ZM34.28,191.92h-.33s-.06.14-.06.14c.11-.04.45.06.39-.14ZM36.83,191.95l.19.09.1-.32-.28.23ZM37.78,191.76c-.25,0-.24.2.01.15v-.15ZM35.59,192.32l-.09-.1-.12.09h.2Z"/> <path class="cls-1" d="M30.36,177.78l.07.14-.16-.04.02.21.3-.03.04-.13-.16-.06.07-.11.13.04-.04.11c.13.04.08-.1.12-.12.25-.08.3.14.45.19.06.02.12-.03.18,0,.01,0,.23.2.23.21.01.05-.05.16-.01.24l.25-.07c.14.24-.14.33-.11.53.16-.04.22-.09.36.02l-.08-.3c.42-.15.58.29.88.5,1.34,2.24-.36,4.73-2.78,4.82-.03,0-.03-.09-.07-.09-.77-.14-1.29-.1-2.02-.5-.62-.34-1.4-1.4-1.43-2.13s.1-1.39.52-1.99c.57-.83,1.89-1.45,2.87-1.45.15,0,.25.11.38.03ZM30.66,178.16c-.19-.02-.19.15-.28.26h.24s.04-.26.04-.26ZM30.26,178.25c-.1-.06-.32.24-.28.28l.31.02c.03-.12.03-.2-.03-.31ZM31.54,178.69c-.05-.05-.07-.12-.16-.12-.21,0-.54.16-.78.07,0,.14.12.15.21.14l-.13.27c.19-.06.24.06.35.18l.26-.18c0,.13.05.11.16.09-.06-.18.14-.19.17-.36.02-.08-.05-.06-.08-.08ZM28.69,178.96h-.1s.01.16.01.16h.1s-.01-.16-.01-.16ZM30.81,179.4c-1.41-.72-3.83,1.38-1.91,2.53,1.32.79,3.6-.44,2.8-1.93-.16-.3-.63-.4-.54-.74-.11.07-.21.1-.33.03v.1ZM32.45,179.51c-.18-.03-.05.23-.23.23v.05c.15-.03.04.08.14.14l.26-.23-.17-.19ZM32.09,180.06l-.19.03-.05.15.21.03.03-.21ZM32.55,180.7l-.1.03.25.26.07-.11c-.16.04-.19-.17-.22-.19ZM32.58,181.01c-.18-.02-.26.28-.33.32s-.23-.06-.25.1l.15.03.06.06c-.05-.12.23-.1.34-.19l-.1-.04c-.05-.13.12-.11.13-.27Z"/> <path class="cls-1" d="M50.15,167.71c-.07-.05-.08-.09-.14-.14l.04.2c-.16-.1-.3-.39-.39-.58-.04-.09-.05-.29-.06-.31-.02-.03-.1-.01-.13-.07-.02-.04.03-.18-.02-.24-.05-.07-.15-.08-.21-.14-.14-.15-.05-.37-.12-.55l.36-.19.08.09-.09.11c.12-.01.31.02.34-.13l-.21-.09c.13,0,.45.06.22.16l.36.31c.22.19.25.65.35.81.04.06.14.07.19.12.24.27.37.76.5,1.1.07.2.11.35.17.53.18.52.41,1.06.51,1.55.02.08.06.48.02.51l-.21-.03.1-.06v-.1c-.1-.01-.18-.03-.17-.14l.14-.12-.4.09.12.2c-.15.04-.26.06-.28.23.26-.12.3-.03.51,0l-.04.16c.13,0,.13,0,.17-.12.05.17.22.12.24.13.01,0,0,.25,0,.26-.04.07-.17.01-.08.21l-.22.07c-.03.18.1.15.16.21.02.03.01.1.04.12.07.05.19-.1.16.26l-.14-.19-.06.19c.18.04.18.04.22.22-.24-.06-.15.04-.35.08,0-.06.02-.1.04-.16l-.29.13c0,.09.21.04.26.03,0,.07.02.14.02.21.17.02.2-.08.18-.22.42.05.3.42.33.72s.18.84.13,1.12c-.05.26-.01.15,0,.43,0,.17-.02.54-.15.64.28-.02.1.18.05.33l-.16-.14-.11.19h.3c.01.17,0,.46-.22.43l.12.17c-.24.14-.17.38.06.12-.1.32.26.75-.23.81v.15c-.15-.11-.28-.03-.45-.01,0,.16.1.13.21.09-.16.42.09.3.38.23,0,.2.09.54-.21.54.04-.13,0-.16-.07-.25h.2s-.27-.15-.27-.15v.16s-.18,0-.18,0c-.14.07-.15.24,0,.32.23.12.48-.21.51.4-.35,1.06-.62,2.16-1.15,3.15l-.16-.09c.08.2-.24.31-.26.35-.03.05.03.34-.16.03l-.1.06c-.01.09.08.15.1.21.03.13.1.64.02.73-.01.02-.21.13-.26.25-.05.11.03.36-.15.47l-.18-.09c.16.3-.08.58-.35.65l.11.07c-.06.18-.16.34-.26.49-.08.12-.65.9-.71.91-.04,0-.11-.11-.13-.08.14.22-.17.47-.32.63-.15.15-.17.17-.31.33-.05.06-.16.07-.18.11s.01.13,0,.14c-.01.02-.24-.1-.25.07l.16.04c-.16.05-.3.18-.42.28-.25.21-.37.45-.59.64-.1.09-.4.27-.52.2.02.22-.1.18-.17.26-.1.1-.38.4-.48.45-.36.21-.67.46-1.01.71-.31.23-.64.37-.9.58-.17.13-.34.22-.56.15,0,0,.04.07.03.1-.06.12-.92.36-1.07.51-.24-.18.19-.42.22-.64-.2.05-.21-.21-.42-.2l.21-.1c.07.18.12.03.18.05.01,0,.05.14.17.08l-.08.27.55-.12.06-.5-.16-.12c.12-.05.32-.3.39-.34.48-.27.92-.56,1.38-.82.19-.11.47-.46.71-.54l.28.17.03-.1.23.04s-.04.12-.04.16l-.06-.1h-.1s0,.15,0,.15l-.14.02.06.15-.17.02-.09-.1c.02.17-.17.13-.26.23-.04.06.11.21.2.19l-.14.17.2-.04-.07-.17c.17.02.19-.17.24-.2.09-.06.29-.07.39-.17.02-.05-.06-.12-.06-.14h.12s.02-.14.02-.14c-.12-.06-.25-.11-.28-.26-.09.03,0,.21-.16.22-.03,0-.1-.09-.09-.15.18.03.14-.11.21-.18.41-.38,1.01-.8,1.37-1.21.06-.07.07-.16.13-.22l.06.15c.09-.05.13-.25.14-.27.32-.52,1.04-1.24,1.47-1.87.05-.07-.07-.16.2-.16.01-.33.22-.39.49-.3l-.22-.14c.09-.08.03-.21.05-.26.03-.05.11-.07.14-.12.13-.23.26-.63.56-.67l.1.09.12-.06c-.07.33.27.22.27.1,0-.07-.07-.14-.07-.19,0-.04.16-.01.09-.14l-.2.07-.02-.17.09-.09-.21-.03-.09.11c0-.06-.01-.11,0-.17.02-.12.23-.79.28-.88.17-.28.13-.17.26-.52s.11-.56.55-.55l-.33-.02-.03-.1s.08,0,.09-.05c.06-.15.12-.39.17-.56.06-.19-.07-.42.33-.22l-.02-.26-.04.16c-.18-.05-.19-.24-.19-.4l.17.19c-.11-.35.04-.78.21-1.08l-.11-.04c.13-.36.06-.79.2-1.17l-.11-.12.52.14-.2.04c-.04.14.11.08.11.12,0,.11-.18.18,0,.29.09.01.14-.23.32-.13l.03-.26-.2.07-.04-.41-.22.07-.15-.19-.08.27.05-.58.16.04-.03-.36.19-.1c-.08-.13-.14-.13-.23-.26l.22-.17.18.08c.01-.32-.4-.2-.4.09-.16-.26.09-.14-.01-.37l.18-.07c-.07-.17-.21.07-.24-.13-.02-.14.12-.19.1-.32l-.15.06.07-.13-.13-1.16.16.04c.03-.14-.16-.11-.17-.17,0-.05.04-.12.02-.19-.04-.22-.02-.16-.03-.32,0-.13-.07-.33-.12-.46l.09-.06c-.27-.26-.24-.77-.32-1.14-.05-.26-.05-.28-.08-.54,0-.03-.09-.02-.13-.08-.04-.09-.17-.49-.13-.55h.11c.17-.1-.21-.18-.26-.25-.01-.02-.12-.32-.15-.39-.11-.28-.13-.6-.19-.8-.02-.06-.12-.04-.15-.11-.05-.1-.04-.29-.13-.39,0-.04.09-.02.1-.03-.05.06.12.2.16.14s-.12-.2-.16-.14c0-.01-.01-.07,0-.1.1.07.22.13.33.2.04.02.12,0,.14.03.05.05-.03.33.19.29-.08-.23-.16-.28-.04-.51l-.24-.08-.05.11h-.17c.09-.15.1-.35.06-.54-.02-.09-.09-.07-.1-.08-.02-.05.06-.16-.09-.22-.24-.1-.08.41.03.41-.1.1-.05.26-.07.4ZM49.75,166.08l-.23-.03-.06.21c.09,0,.15-.05.22-.09.04-.02.11.05.07-.09ZM49.9,166.07c-.23-.02-.01.22.06.15l-.06-.15ZM49.83,166.39l-.2-.04c-.01.13.12.13.19.19v-.15ZM49.71,166.71c.01.13.31.08.3,0,0-.11-.24-.03-.3,0ZM50.48,167.24s-.03-.05-.03-.08h-.05s.01.13.01.13l.15.07v-.1s-.07,0-.09-.02ZM50.68,167.45c-.23-.02-.01.22.06.15l-.06-.15ZM50.76,168.28c-.13,0-.16.1-.13.22h.1s.03-.22.03-.22ZM51.23,169.06s.1-.2-.05-.25v.21c-.2-.17-.23,0-.25.2l.11.05c-.26.18-.19.5.07.25.14-.13.06-.26.39-.22-.06-.04-.09-.19-.1-.2-.07-.06-.17-.02-.18-.03ZM51.55,169.76c-.09.07-.35-.06-.29.13l.29-.13ZM51.63,170.12l-.12-.2.07.2-.15.06.31.03v-.15s-.11.06-.11.06ZM52.28,172.92l-.24.1c.11.05.17.07.17.22l.07-.32ZM51.94,173.22c-.23-.14-.15.32.13.24.02-.03-.11-.22-.13-.24ZM52.17,174.69l.02.26h.1s-.02-.27-.02-.27h-.1ZM52.18,175.37l-.25.02c-.06.03.24.17.25-.02ZM51.85,178.57c-.17-.03-.24-.03-.38.08-.04.03-.1-.02-.06.11l.36.07.08-.27ZM51.6,179.38c-.22-.11-.31.47.08.29l-.05-.09.09-.02-.13-.19ZM51.22,179.61c-.25,0-.24.2.01.15v-.15ZM51.15,179.98h-.07s-.11.17-.11.17c.09,0,.15,0,.19-.1v-.08ZM51.37,180.12h-.07s-.11.17-.11.17c.09,0,.15,0,.19-.1v-.08ZM50.98,180.93l-.14-.14-.07.08v.08s.21-.02.21-.02ZM51.05,181.08l-.21-.03c0,.13.1.17.21.14v-.1ZM49.32,184.61s.14-.31.13-.32c-.18-.02-.29.5-.13.32ZM48.92,184.92c-.12-.05-.24.08-.13.13h.31c0-.09-.08-.03-.14-.06-.02-.01-.02-.06-.03-.07ZM47.47,186.75c-.07-.07-.42.07-.44.1-.01.02-.06.44-.04.47.05.06.12.04.18.03l-.05-.2.35-.39ZM46.19,187.9l-.16-.09-.08.27.24-.18ZM44.82,189.06c-.28-.38-.43.32-.74.01-.43.65.21.49.52.16.07.19.24.09.32-.06l-.1.04c-.12-.03-.18-.16-.01-.16ZM43.78,189.41l-.21-.03.14.14h.07s0-.11,0-.11ZM43.47,189.84c.16.04.3,0,.38-.15-.14-.08-.49-.33-.51,0,0,.04.12.15.13.15Z"/> <path class="cls-1" d="M27.04,176.84c-.53.28-1.21.43-1.79.68-.48.21-.94.57-1.38.78-.14.07-.39.11-.55.1-.17-.01-1.04-.29-1.24-.37-.3-.11-.79-.32-.99-.56-.28-.33-.4-.62.05-.85,1.11-.19,2.26-.24,3.36-.46,2.2-.43,4.79-1.04,6.91-1.72.55-.18.57-.27,1.01-.51.63-.34,1.64-.28,2.29,0,.7.31.74,1.45-.04,1.63-.31.07-.78.08-1.11.09-.55.02-1.02-.06-1.56.06-.12.03-.27.14-.31.15-.06,0-.19-.07-.36-.05-1.28.16-2.79.65-4.03,1.02-.1.03-.25,0-.27,0ZM33.33,174.34c-.22-.04-.11.11-.19.2-.06.06-.22.09-.28.17-.04.05-.02.13-.05.17-.05.09-.21-.03-.14.2l.26-.23.11.09c.21-.1-.07-.26.08-.32.21-.09.17.24.16.35.1-.06.06-.2.24-.18,0-.09-.1-.03-.16-.06-.12-.07-.13-.29-.03-.39ZM31.49,174.82c-.23.03-.19.33-.26.49.25-.1.24.06.31.1.2.11.23-.33.49-.28-.11-.32-.3-.31-.54-.11l-.08-.09.09-.11ZM30.33,175.02l-.1.02.07.36.1-.02-.07-.36ZM31.16,175.21l-.21-.03.07.2.14-.17ZM29.76,175.39c-.13,0-.16.1-.13.22l.13-.22ZM27.07,176.09l-.17-.19.02.26.15-.07ZM26.67,176.23s-.04-.13-.09-.15l-.12.06c0,.09.18.12.21.08Z"/> <path class="cls-1" d="M27.93,167.99c.34.14,1.15.58,1.38.85.29.33.34.65.12,1.05-.11.2-.4.35-.35.63.35.06.7.11,1.05.11.67,0,1.46-.18,2.09.08.45.2,1.03,1.21.68,1.67-.45.6-1.05.21-1.57.04-.56-.19-.98-.38-1.52-.61-.17-.07-.36-.11-.51-.16-.3-.1-.6-.2-.88-.34-.12.16-.27.27-.4.41-.29.29-1.13,1.36-1.44,1.53-.1.06-.23.03-.35.08-.18.08-.56.42-.81.55-.36.19-1.23.58-1.61.68-.24.06-.53.03-.78.05l-.1-.26c0-.1,1.06-.62,1.25-.76.96-.72,2.18-2.25,2.76-3.3.15-.27.35-.67.21-.99-.01-.03-.07-.02-.09-.05-.03-.04-.04-.12-.08-.15-.05-.04-.18-.05-.28-.14-.38-.32-.33-.9.15-1.07.38-.14.74-.05,1.1.1ZM27.66,171.11l-.37-.17c-.06.22.05.25.21.34v-.12s.16-.05.16-.05ZM27.19,171.61h-.15s.14.16.14.16v-.16ZM30.5,171.58c-.09,0-.16.07-.14.17l.16.04-.02-.21ZM27.2,172.29l-.07-.2c-.24.08-.16.23.07.2ZM26,172.5c0-.08-.03-.11-.09-.15l-.11.22.2-.07ZM26.13,172.85c-.07-.06-.2.15-.13.22s.2-.15.13-.22Z"/> <path class="cls-1" d="M22.65,184.22s.1-.01.15.03c.1.09.14.35.29.43l-.09.09c.11,0,.27.05.34.13.12.13.4.68.44.71.1.09.39.14.44.35l-.2.02.12.2c.31-.32.34.13.44.21.07.05.4.16.49.23.08.06.1.2.17.28.55.58,2.46,1.69,3.2,2.01.23.1.56.09.58.11.01.02,0,.1.02.14.05.05.38.11.44.15.03.02.05.1.11.12.78.39,1.61.59,2.52.76,1.76.32,3.5.43,5.31.32.34-.02.66-.26.95.12-.32-.04-.49.22-.8.12l-.06-.15c.1.18-.29.25-.41.22-.12-.02-.27-.25-.35-.16-.09.11.23.1.07.18-.12.06-.73.13-.87.1-.05-.01-.05-.1-.07-.09-.14.03-.29.29-.34-.07-.18.35-.36.18-.67.16s-.46.17-.63-.2h-.07c.06.08-.31.2-.36.2-.1,0-.15-.11-.23-.13-.56-.13-1.29-.07-1.95-.25-.16-.05-.36-.07-.35-.28l-.16.16c-.19-.15-.43-.11-.6-.16-2.13-.64-4.68-2.14-6.25-3.73-.08-.08-.18,0-.09-.2-.2,0-.41-.28-.56-.43-.51-.53-1.21-1.36-1.63-2.01-.11-.17-.16-.5-.17-.52-.04-.04-.13,0-.19-.07-.1-.11-.12-.38-.24-.49.37-.3-.09-.16-.15-.22-.05-.05-.29-.44-.32-.52-.06-.13.24-.05.24-.2l-.21.07c-.07-.01-.22-.3-.22-.36,0-.02.17-.06.09-.19l-.19-.03c.03-.24-.13-.27-.19-.45-.03-.08.01-.17,0-.2-.02-.04-.31-.19-.12-.36-.18.04-.1-.22-.13-.35h.26s.07.16.08.2c.05.16.16.36.26.52.32.53.55,1.17.86,1.74.13.24.41.19.56.58.07.18.39,1.09.49,1.19Z"/> <path class="cls-1" d="M31.34,159.56s-.06.24-.08.29c-.12.18-.66.32-.88.27l.08-.19c-.25-.09-.14.37-.17.4-.24-.05-.35.16-.52.2-.12.03-.26.01-.39.05-.19.05-.41.32-.44.33-.04,0-.11-.08-.19-.05-.08.02-.37.22-.47.26-.14.06-.41.1-.52.16-.06.03,0,.12-.05.16-.2.14-.6.28-.83.43-.94.6-1.81,1.3-2.63,2.04-.56.5-1.09,1.01-1.55,1.6-.13.17-.19.42-.33.57-.11.13-.29.17-.38.34-.09.16-.14.45-.22.62-.77,1.56-1.31,2.88-1.66,4.59-.08.36-.03.45-.06.75,0,.02-.14.11-.17.25-.05.25.06.39.06.5,0,.03-.16.42-.18.55-.02.13.03.38.02.44-.01.06-.11.05-.13.13-.03.1.07.45-.11.58l.11.09-.28.2c-.23-.3-.07-.72-.06-1.07,0-.29-.02-.56-.09-.82-.12-.42.13-.46.22-.75.11-.36.16-1.13.3-1.45.04-.09.36-.29.07-.38.04-.05.08-.1.1-.15.36-1.19.72-2.26,1.38-3.3.16-.25.22-.5.41-.79.04-.06.32-.45.34-.47.06-.04.13-.04.2-.04-.12-.22-.02-.17,0-.23.03-.05.02-.14.06-.17.07-.06.31-.02.32-.18,0-.07-.12-.2.1-.27.12-.04.09.2.24-.13l-.11-.04c.02-.14.14-.13.17-.16,1.83-2.16,3.23-3.12,5.76-4.35.69-.33,1.06-.39,1.79-.56.24-.06.45-.33.77-.22Z"/> <path class="cls-1" d="M32.79,158.08l-.18-.04c.02.09-.21.14-.22.13-.02-.02,0-.19-.17-.22.04-.05.07-.11.13-.13.24-.1.84-.06,1.15-.11.48-.09.7-.24,1.24-.2.4.03.8,0,1.2.02.35.02.76.12,1.17.18.92.12,2.23.33,3.12.64.15.05.2.21.28.25.14.06.19-.05.23-.05.09,0,.37.17.42.25.02.03,0,.28.11-.01h.09c.08.06.64.16.56.31l-.46-.06.08.19c.11-.02.28.03.37.01.16-.04.1-.16.4-.06.27.09.23.24.32.3.05.03.14-.05.25-.03.05.01.88.48.93.52.09.07.09.18.1.19.04.03.15-.02.21-.01.05,0,.09.16.2.14.05.2-.25.09-.33.03l-.1.32c-.07.01-.13-.24-.13-.27,0-.06.15-.07.14-.15l-.25.05-.13-.32c-.25-.07-.22.09-.29.15-.05.05-.19-.04-.19.09h.25c-.14.32-.21.43-.45.1l.14-.14-.2.04v.13c-.05.05-.22-.09-.21-.19l.21.03.02-.37s.24.17.31.05c-.25-.19-.53-.25-.82-.37-.14.05.03.41-.12.37-.19-.05,0-.12,0-.14.12-.69-.29-.54-.41-.08-.1.02-.02-.11-.09-.15-.03-.02-.21-.04-.23-.03-.09.11.15.17.12.2l-.25.07.03-.26-.45.04.04-.16c-.31.12-.59.06-.75-.23-.27.16-.5-.06-.76-.11-.34-.08-.71-.1-1.07-.18-.17-.04-.46.04-.42-.2l-.06.16c-.3-.14-.66-.11-1-.15-.71-.08-1.53-.21-2.26-.18v-.05s-.31.03-.31.03v.05c-.13,0-.52.1-.57.09-.08-.01-.14-.07-.35-.08-.07,0-.18-.07-.23-.06-.03,0-.19.42-.42.17l.09-.14-.18-.04c-.13.46-.54.17-.81.44-.15-.17.54-.52.63-.63l.09.18.2-.05-.05-.09.12-.07-.04-.1c.14-.05.08.11.15.15.17.08.38-.13.35-.27s-.4.06-.51.02v.1ZM37.37,158.14s.05-.15-.01-.18c-.36-.17-.16.34.01.18ZM40.47,158.7h-.1s-.03.22-.03.22h.15s-.02-.22-.02-.22Z"/> <path class="cls-1" d="M34.6,158.44v.05s-.3.03-.3.03v-.05c.1,0,.2-.02.3-.03Z"/> <path class="cls-1" d="M49.06,182.24c-.01.12.13.18.1.3-.1.43-.58.92-.74,1.33-.88,1.23-1.88,2.35-3.01,3.33-.21.09-.45.38-.62.47-.23.13-.2-.07-.23-.06-.11.09-.03.15,0,.26l-.21-.03v.16c-.1-.2-.19-.1-.08.06l-.1-.04c-.03.18-.12.23-.29.23l.06.1-.91.49c-.28-.07-.09.06-.19.13-.14.1-.41.1-.54.24-.1.03-.21-.13-.19-.23.24-.12.46-.31.7-.48.37-.27.85-.66,1.33-.82.12-.04.24,0,.35-.05l-.11-.09c.18.03.14-.12.21-.18.1-.09.26-.2.38-.3.79-.66,1.64-1.43,2.31-2.24.09-.11.23-.45.35-.54.07-.06.16,0,.17-.01.04-.04.38-.77.49-.93.17-.26.42-.48.57-.77l.06.1.15-.12-.1-.23.09-.09Z"/> <path class="cls-1" d="M39.46,159.76c.06.03.17-.02.26,0,.19.05.87.23,1,.31.03.02.11.14.1.15-.34.19-.37.06-.66-.02-.45-.12-.91-.22-1.35-.36l-.06-.12.2-.02-.09-.15-.21.23-.09-.14c-.44.17-.96-.09-1.38-.14-.73-.08-1.55-.07-2.26-.1-.29-.01-.54-.07-.83,0l.04-.11c-.21.11-.27-.08-.29-.08-.09,0-.22.21-.35.23-.06,0-.11-.06-.15-.05-.36.03-.74.13-1.05.12-.04,0-.03-.09-.04-.1h-.1c-.14.39-.66.64-.51,0l.13.04c.05-.21.25-.09.4-.11.69-.12,1.43-.31,2.16-.33,1.66-.03,3.64.04,5.14.73Z"/> <path class="cls-1" d="M48.12,165.97l.18-.02c.07.1.09.22.16.32.15.22.33.47.48.72.53.91.99,1.87,1.34,2.87l-.08.18.11.02c-.08.24.02.15.06.21.15.23.1.33.15.54.14.51.29,1.02.37,1.52.01.1.07.52.06.57,0,.01-.28.16,0,.11.1.34.05.67.08,1l-.16.13c-.17-.12-.01-.35-.02-.49-.02-.19-.18-.66-.23-.91-.07-.35-.08-.43-.19-.79-.02-.08-.09-.37.04-.32l-.17-.17.15-.04-.11-.07.09-.09-.21-.07c-.06-.15-.04-.43-.07-.56-.02-.06-.1-.1-.12-.19-.02-.08,0-.27-.06-.39l.1.02-.08-.28-.14.17c0-.17-.2-.41,0-.49-.21-.11-.43-.38-.41-.63,0-.01.18-.1.09-.2-.1-.11-.07.14-.14.12-.06-.21.15-.11.05-.32-.07-.15-.1-.14-.24-.08.04-.19-.2-.33-.2-.48,0-.02.17-.06.09-.19-.3.16-.15-.18-.17-.19-.01,0-.1.03-.14,0-.03-.02-.05-.18-.13-.21l.1-.03.03-.21-.25.02c-.11-.19-.08-.37-.06-.58-.03-.08-.15-.05-.19-.08-.12-.1-.13-.12-.28-.23,0,0,.02-.08,0-.1-.05-.06-.17,0-.14-.14l.15-.06c-.27.04-.22-.09-.32-.2-.14-.16-.39-.31-.3-.52h-.15s.01-.4.12-.34c.22.22.38.49.57.73.15.19.27.08.14.43Z"/> <path class="cls-1" d="M50.64,178.73l-.16-.09c-.02.14.07.26.08.38.01.14-.33,1.2-.42,1.36-.04.07-.09.11-.17.12l.11.07c-.05.22-.19.42-.27.63-.04.11-.02.24-.05.32s-.26.19-.33.28l-.12-.14.14-.12-.15-.04s.22-.18.22-.19c.03-.12-.08-.25-.06-.29,0-.02.14-.08.21-.18.15-.25.11-.55.26-.78.03-.05.13-.07.14-.09,0-.02-.03-.25.01-.4.02-.06.09-.06.09-.1.02-.09.04-.57.06-.6l.16.04-.1-.22.18-.88c.06-.11.32-.09.37.05l-.21.88Z"/> <path class="cls-1" d="M19.73,175.29c-.03.06.03.28.02.3-.02.03-.13.05-.13.1,0,.06.09.13.1.2.01.08-.08.2-.05.32.01.06.08.1.09.15.02.1-.16.48-.14.5l.16.09-.15.04.04.38h-.15s-.11-.57-.11-.57l.04-.11.1.02c.02-.14-.04-.07-.11-.12l.08-.24-.16-.04c.15,0,.2-.09.23-.23l-.24.12.09-.14c-.18-.06-.14-.37-.15-.55l.44-.23Z"/> <path class="cls-1" d="M48.43,164.44s-.03.07.02.12c.16.16.71.35.4.54.16.12.18.18-.03.19l-.06.21-.05-.14h-.14c.08-.21-.11-.28-.14-.33-.03-.06-.01-.13-.03-.15-.09-.13-.3-.07-.34-.17l-.02-.22c.09-.04.31-.09.39-.03Z"/> <path class="cls-1" d="M51,176.98l-.2.02c0,.12.15-.05.16.12,0,.03-.11.49-.13.51-.16.15-.22.03-.25-.14l.15-.06-.2.02c.15-.18.09-1.17.23-1.21.36.08.22.49.24.76ZM50.93,176.73c-.31,0-.22.33,0,.08v-.08Z"/> <path class="cls-1" d="M19.82,177.92h.08c-.06.21.06.14.07.19.06.18-.02.44.01.55.02.09.22.21.17.38l-.14-.09-.19.07-.11-.35.2-.04c-.1-.06-.09-.12-.07-.23l-.2.02-.09-.58.06-.07.13.03.05-.32c.21.1-.03.37.03.45Z"/> <path class="cls-1" d="M46.37,163.71s.11,0,.04.12h.15c-.07.52.31.37.4.45.06.05.07.21.22.24l-.09.16.26.05c-.41.24-.36-.26-.68-.25l.03-.21-.21-.04.04-.11c-.26.04-.21-.08-.29-.16-.14-.15-.21-.12-.06-.37.1-.03.13.06.18.12Z"/> <path class="cls-1" d="M44.24,161.12h-.09c.06-.23-.22-.38.02-.61l.8.19c.02.14-.07.18-.19.17l-.04-.15c-.14,0-.19.19-.23.21-.08.06-.31-.02-.28.19l.25-.02v.15s-.24.01-.24.01l-.02-.15Z"/> <path class="cls-1" d="M45.42,161.22v.15s.24-.07.24-.07c.06.11-.02.25.14.27l-.04.18-.34.07-.07-.23c-.15-.03-.08.13-.19.17v-.16c-.07-.04-.15,0-.13-.14.02-.03.21-.08.25-.11.05-.04,0-.17.14-.14Z"/> <path class="cls-1" d="M40.27,189.99c-.11.3-.61.35-.85.18,0,.13-.12.22-.24.23,0-.1-.06-.31.04-.37.13-.07.13.09.17.09.23.02.46-.11.62-.26l.25.13Z"/> <path class="cls-1" d="M20.31,179.71l-.1-.04s.14.21-.03.26c0-.13-.28-.42-.28-.48-.06-.47.47-.08.42.26Z"/> <path class="cls-1" d="M19.08,178.41c.08.06-.07.37-.09.45-.02.11.12.22-.2.3l.04-.18-.11-.05c0-.19.13-.26.21-.37,0-.01.02-.27.15-.15Z"/> <path class="cls-1" d="M39.88,190.87s.27.17.23.22c-.26-.11-.25.24-.51.25l-.2-.19c0-.15.29-.06.3-.08l.03-.19s.09-.04.14-.02Z"/> <path class="cls-1" d="M47.27,163.24c-.03.2.18.37.36.29l.04.14c-.1.02-.15-.06-.24-.08-.28-.06-.5.01-.57-.42l.2.19.21-.12Z"/> <path class="cls-1" d="M51.07,174.33l.02.38c-.14.25-.26-.06-.11-.21h-.2s.29-.16.29-.16Z"/> <path class="cls-1" d="M43.1,161.3s.1,0,.14.03c.04.04.05.16.06.17.03.02.16-.12.23-.02l.05.31c-.21.05-.2-.09-.28-.19-.05-.07-.15,0-.06-.19l-.3.08.09-.14-.17-.17c.17-.06.16.07.23.12Z"/> <path class="cls-1" d="M47.6,163.78c.09,0,.29.41.15.5l-.25-.32.1-.18Z"/> <path class="cls-1" d="M43.93,161.77l.03.08h.17s.05.25.05.25c-.06.06-.63-.24-.24-.33Z"/> <polygon class="cls-1" points="23.41 188.52 23.04 188.32 23.12 188.03 23.41 188.52"/> <path class="cls-1" d="M46.05,162.1c.1.11-.28.46-.24.13h-.2c.06-.19.3.02.44-.13Z"/> <path class="cls-1" d="M38.98,190.36c.04.21-.27.17-.39.14.05-.17.27-.12.39-.14Z"/> <polygon class="cls-1" points="31.58 176.47 31.22 176.43 31.43 176.23 31.58 176.47"/> <path class="cls-1" d="M44.88,161.53c-.1.02-.03-.12-.08-.19-.02-.02-.13.03-.1-.11l.24-.18-.06.47Z"/> <path class="cls-1" d="M51.03,175s.02.07,0,.09l-.24.03-.03-.31.27.18-.06-.15h.1s.06.12.06.12c-.02.04-.09.02-.1.03Z"/> <polygon class="cls-1" points="45.99 162.57 45.97 162.36 46.24 162.47 45.99 162.57"/> <polygon class="cls-1" points="41.39 189.42 41.64 189.39 41.66 189.55 41.4 189.57 41.39 189.42"/> <path class="cls-1" d="M41.41,160.69l-.26-.08c.01-.29.24-.13.26.08Z"/> <polygon class="cls-1" points="18.81 177.66 18.77 177.76 18.57 177.78 18.59 177.62 18.81 177.66"/> <polygon class="cls-1" points="51.03 175.63 51.06 175.88 50.79 175.75 51.03 175.63"/> <polygon class="cls-1" points="50.85 175.85 50.95 176.02 50.83 176.17 50.86 176.01 50.71 175.99 50.85 175.85"/> <polygon class="cls-1" points="49.16 182.18 49.3 182.07 49.2 182.33 49.1 182.11 49.16 182.18"/> <path class="cls-1" d="M42.19,160.93l.25-.02-.06.15c-.17.03-.18-.12-.19-.13,0,0-.07.02-.11-.03-.03-.04-.14-.24-.12-.26.17-.06.21.28.23.29Z"/> <path class="cls-1" d="M46.5,161.95l-.2.07-.02-.26c.08-.04.26.12.22.19Z"/> <path class="cls-1" d="M17.5,175.44c.15,0,.15.35.06.36-.12,0-.02-.28-.06-.36Z"/> <polygon class="cls-1" points="52.12 177.61 52.35 177.33 52.3 177.59 52.12 177.61"/> <path class="cls-1" d="M40.82,189.88l-.21-.03v-.08s.06-.08.06-.08c.12,0,.15.09.14.19Z"/> <path class="cls-1" d="M19.24,179.02s-.04.31-.12.32c-.02-.12-.06-.32.12-.32Z"/> <polygon class="cls-1" points="50.66 182.28 50.77 182.31 50.7 182.59 50.59 182.57 50.66 182.28"/> <path class="cls-1" d="M47.05,163.05l-.25.02c0-.22.16-.19.25-.02Z"/> <path class="cls-1" d="M48.12,163.63l-.26-.03v-.05s.16-.06.16-.06c.07.03.1.07.09.14Z"/> <polygon class="cls-1" points="18.97 177.75 18.99 177.95 18.84 177.97 18.87 177.76 18.97 177.75"/> <path class="cls-1" d="M41.32,190.36l.16.12c-.12.17-.22.06-.16-.12Z"/> <polygon class="cls-1" points="47.73 163.3 47.63 163.31 47.62 163.1 47.69 163.1 47.77 163.17 47.73 163.3"/> <path class="cls-1" d="M41.47,190.35l.19-.12c.02.09.02.15-.06.21l-.13-.09Z"/> <polygon class="cls-1" points="43.17 160.48 43.37 160.47 43.38 160.57 43.18 160.59 43.17 160.48"/> <path class="cls-1" d="M42.1,159.85v.1s-.06,0-.06,0c-.06-.07-.2-.06-.19-.14l.26.03Z"/> <path class="cls-1" d="M19.38,179.48l-.16-.04v-.08s.06-.08.06-.08c.08.05.1.1.09.2Z"/> <path class="cls-1" d="M45.57,162.97c-.02.1-.1.13-.19.12v-.1s.19-.02.19-.02Z"/> <polygon class="cls-1" points="42.55 189.89 42.56 189.99 42.41 190 42.39 189.85 42.55 189.89"/> <polygon class="cls-1" points="47.43 162.75 47.44 162.86 47.29 162.92 47.28 162.77 47.43 162.75"/> <path class="cls-1" d="M17.72,176.19c-.02.07-.14-.17-.12-.25.12.02.12.15.12.25Z"/> <polygon class="cls-1" points="49.13 164.73 49.2 164.93 49.03 164.82 49.03 164.74 49.13 164.73"/> <path class="cls-1" d="M50.96,175.37c-.02.1-.1.13-.19.12v-.1s.19-.02.19-.02Z"/> <path class="cls-1" d="M47.04,162.37l.06.15c-.08.07-.29-.17-.06-.15Z"/> <path class="cls-1" d="M46.12,161.68c-.09-.03-.18-.1-.17-.19.09.03.18.1.17.19Z"/> <path class="cls-1" d="M44.97,161.36c-.02-.09.05-.18.13-.22.02.09-.05.18-.13.22Z"/> <polygon class="cls-1" points="42.08 159.64 41.87 159.64 41.99 159.55 42.08 159.64"/> <polygon class="cls-1" points="47 162.63 47.14 162.83 47.06 162.88 46.92 162.69 47 162.63"/> </g></svg>');
        $('#log > div > button').css('color', '#05090a');
        $('#log > div > button:nth-of-type(1) > img, #log > div > button:nth-of-type(4) > img').css('filter', 'none');

        $('#ticketText').html(`
            <p>${comp[0]} ${round}</p>    
            <p>${home[0]} ${homeScore}:${awayScore} ${away[0]}</p>
            <div>
                <img src = './files/${home[1]}_s.png'>
                <img src = './files/${away[1]}_s.png'>
            </div>
            <p>${y}.${m}.${d}.(${dayName}) ${t}</p>    
            <p></p>
            <p>${safeComment}</p>    
        `)

        if (seat[0] == '') $('#ticketText > p:nth-of-type(4)').text(stadium || '');
        else if (seat[1] == '') $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역`);
        else if (seat[2] == '') $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역 ${seat[1]}열`);
        else $('#ticketText > p:nth-of-type(4)').text(`${stadium ? stadium + ' | ' : ''}${seat[0]}구역 ${seat[1]}열 ${seat[2]}`);
    }

    const isHome = (home[1] == 'seouleland') ? 1 : 0;
    const homeScoreNum = Number(stripPkScore(homeScore));
    const awayScoreNum = Number(stripPkScore(awayScore));
    if (!isNaN(homeScoreNum) && !isNaN(awayScoreNum) && ((isHome && (homeScoreNum > awayScoreNum)) || (!isHome && (homeScoreNum < awayScoreNum)))) {
        $('#stamp').css('display', 'block');
    } else $('#stamp').css('display', 'none');
}

function addLog(data, matchlog, uid, editDate) {
    let date, id, section, row, seatNum, comment, style;

    const matchLookup = {};
    const matchKeys = Object.keys(data).sort(); 
    
    matchKeys.forEach(key => {
        const dateStr = `${key.substring(0, 4)}-${key.substring(4, 6)}-${key.substring(6, 8)}`;
        matchLookup[dateStr] = data[key];
    });

    const matchDates = Object.keys(matchLookup);

    const todayId = new Date().toLocaleDateString('en-CA').split('-').join('') + '0';
    const pastMatches = matchKeys.filter(key => key <= todayId);
    
    let latestDateStr;
    if (pastMatches.length > 0) {
        const latestKey = pastMatches[pastMatches.length - 1];
        latestDateStr = `${latestKey.substring(0, 4)}-${latestKey.substring(4, 6)}-${latestKey.substring(6, 8)}`;
    } else {
        latestDateStr = matchDates[0];
    }

    // 수정 모드라면 전달받은 날짜를, 아니면 최근 경기일을 기본값으로 설정
    const initialDate = editDate || latestDateStr;

    // 기존 달력 인스턴스 파기 후 초기화
    if (fpInstance) {
        fpInstance.destroy();
        fpInstance = null;
    }

    // 달력 초기화
    fpInstance = flatpickr("#addLog > input:nth-of-type(1)", {
        enable: matchDates,
        dateFormat: "Y-m-d",
        disableMobile: "true",
        locale: "ko", 
        defaultDate: initialDate, 

        onReady: function(dObj, dStr, fp) {
            const latestBtn = document.createElement("div");
            latestBtn.innerHTML = "가장 최근 경기일로 이동";
            latestBtn.classList.add("flatpickr-latest-btn");
            
            latestBtn.addEventListener("click", () => {
                fp.jumpToDate(latestDateStr);
            });

            fp.calendarContainer.appendChild(latestBtn);
        },

        onDayCreate: function (dObj, dStr, fp, dayElem) {
            const currentDay = dayElem.dateObj;
            const lookupKey = fp.formatDate(currentDay, "Y-m-d");

            if (matchLookup[lookupKey]) {
                const matchData = matchLookup[lookupKey];
                const isHome = (matchData.home[1] === 'seouleland');
                let opponentCode = isHome ? matchData.away[1] : matchData.home[1];
                const img = document.createElement('img');
                img.src = `./files/${opponentCode}_s.png`;
                img.classList.add('calendar-opponent-img');

                if (isHome) {
                    img.classList.add('is-home');
                    dayElem.classList.add('home-match');
                } else {
                    img.classList.add('is-away');
                }

                dayElem.appendChild(img);
            }
        },
        onChange: function (selectedDates, dateStr) {
            updateIdAndLoad(dateStr);
        }
    });

    const resetAddForm = () => {
        $('#addLog > div:nth-of-type(1) > input').val('');
        $('#addLog > textarea').val('');
        $('#addLog > p:nth-of-type(2)').text('');
        $('#addLog > p:nth-of-type(3)').text('');
        $(`input[name="style"][value="1"]`).prop('checked', true).trigger('change');
    };

    const showMatchMeta = (targetId, targetDate) => {
        if (!data?.[targetId]) return;
        const home = data[targetId]['home'][0];
        const away = data[targetId]['away'][0];
        const stadium = (data[targetId]['stadium'] != undefined) ? data[targetId]['stadium'] : '';

        $('#addLog > p:nth-of-type(2)').text(`${home} vs ${away}`);
        $('#addLog > p:nth-of-type(3)').text(`${targetDate.split('-').join('.')}. | ${stadium}`);
    };

    $('#addLog > div:nth-of-type(2) input[name="style"]').off('change').on('change', function() {
        $('#styleSample').empty().html(`<img src = './files/티켓 ${$(this).val()}.svg'>`);
    });

    if (fpInstance) {
        if (editDate) {
            fpInstance.setDate(editDate); 
        } else {
            fpInstance.clear();
            resetAddForm();
            fpInstance.jumpToDate(latestDateStr); 
        }
    }

    function updateIdAndLoad(dateStr, isAuto) {
        if (!dateStr) return;

        const nextId = dateStr.split('-').join('') + '0';
        if (!data?.[nextId]) return;

        // 이미 저장되어 있는지 확인
        if (matchlog[nextId] != undefined) {
            if (fpInstance) {
                fpInstance.close();
                $('#addLog > input:nth-of-type(1)').blur(); 
            }

            const fillData = () => {
                date = dateStr;
                id = nextId;
                const saved = matchlog[nextId];
                const savedSeat = Array.isArray(saved.seat) ? saved.seat : ['', '', ''];
                $('#addLog > div:nth-of-type(1) > input:nth-of-type(1)').val(savedSeat[0] || '');
                $('#addLog > div:nth-of-type(1) > input:nth-of-type(2)').val(savedSeat[1] || '');
                $('#addLog > div:nth-of-type(1) > input:nth-of-type(3)').val(savedSeat[2] || '');
                $('#addLog > textarea').val((saved.comment || "").replace(/<br\s*\/?>/gi, '\n'));
                $(`input[name="style"][value="${saved.style || 1}"]`).prop('checked', true).trigger('change');
                showMatchMeta(nextId, dateStr);
            };

            if (isAuto) {
                fillData(); // 수정 버튼으로 들어온 경우 즉시 입력
            } else {
                setTimeout(() => {
                    if (confirm('이미 기록한 경기입니다. 수정하시겠습니까?')) {
                        fillData();
                    } else {
                        if (fpInstance) {
                            if (date) fpInstance.setDate(date, false);
                            else fpInstance.clear();
                        }
                    }
                }, 100);
            }
        } else {
            date = dateStr;
            id = nextId;
            $('#addLog > div:nth-of-type(1) > input').val('');
            $('#addLog > textarea').val('');
            $(`input[name="style"][value="1"]`).prop('checked', true).trigger('change');
            showMatchMeta(nextId, dateStr);
        }
    }

    if (editDate) {
        updateIdAndLoad(editDate, true);
    }

    // 입력값 저장
    $('#saveLogBtn').off('click').on('click', function() {

        if (!date) {
            alert('날짜를 먼저 선택해 주세요.');
            return;
        }

        const krRegex = /[ㄱ-ㅎㅏ-ㅣ가-힣]/g;
        section = ($('#addLog > div:nth-of-type(1) > input:nth-of-type(1)').val() || '').replace(krRegex, '');
        row = ($('#addLog > div:nth-of-type(1) > input:nth-of-type(2)').val() || '').replace(krRegex, '');
        seatNum = ($('#addLog > div:nth-of-type(1) > input:nth-of-type(3)').val() || '').replace(krRegex, '');
        
        comment = $('#addLog > textarea').val().replace(/\r?\n/g, '<br>');
        style = Number($('input[name="style"]:checked').val() || 1);

        const logData = {
            'comment': comment,
            'seat': [section, row, seatNum],
            'style': style
        };

        set(ref(db, `matchlog/${uid}/${id}`), logData)
            .then(() => {
                alert('기록이 저장되었습니다.');

                matchlog[id] = logData;

                $('#addLog, #addLogBg').fadeOut(300);
                $('body').css('overflow', 'auto');

                const currentYear = $('#matchlogSelect').val() || 0;
                getList(data, matchlog, currentYear);
                
                if (currentYear != 0 && currentYear != id.substring(0, 4)) {
                    $('#matchlogSelect').val(id.substring(0, 4)).trigger('change');
                }

            })
            .catch((error) => {
                alert('저장 실패');
                console.error(error);
            });
    });

    $('#addLog > div:nth-of-type(2) input[name="style"]:checked').trigger('change');
}

function setGauge(len, w, d, l, y) {
    for (let n = 1; n <= 2; n++) {
        if (window['interval' + n]) clearInterval(window['interval' + n]);

        let rate, offset;
        let matchNum = w + d + l;

        if (n == 1) {
            // 무관중 고려한 경기 수 보정
            let adjustedLen = len;
            if (y == 2022) adjustedLen--;
            else if (y == 2021) adjustedLen -= 11;
            else if (y == 2020) adjustedLen -= 22;
            else if (y == 0) adjustedLen -= 34;
            adjustedLen = Math.max(0, adjustedLen);

            rate = (adjustedLen > 0) ? Number((matchNum / adjustedLen * 100).toFixed(0)) : 0;
            offset = (rate / 100) * 212;

            $(`#matchStatList > div:nth-of-type(1) > div:nth-of-type(2) > p > span`).text(`${w + d + l} / ${adjustedLen}`);
        } else if (n == 2) {
            rate = (matchNum > 0) ? Number((w / matchNum * 100).toFixed(0)) : 0;
            offset = (rate / 100) * 212;

            $(`#matchStatList > div:nth-of-type(2) > div:nth-of-type(2) > p > span`).text(`승점 ${(w + d + l > 0) ? (((w * 3) + d) / matchNum).toFixed(2) : '0.00'}`);
        }

        $(`#matchStatList > div:nth-of-type(${n}) .meter`).css({ 'transition': 'stroke-dasharray 1s ease-out', 'stroke-dasharray': `${offset} 283` });

        let startNum = parseInt($(`#matchStatList > div:nth-of-type(${n})`).find('.gauge-text > span').text()) || 0;

        if (startNum == rate) {
            $(`#matchStatList > div:nth-of-type(${n})`).find('.gauge-text > span').text(rate);
        } else {
            window['interval' + n] = setInterval(() => {
                if (startNum < rate) {
                    startNum++;
                } else {
                    startNum--;
                }

                $(`#matchStatList > div:nth-of-type(${n})`).find('.gauge-text > span').text(startNum);

                if (startNum == rate) {
                    clearInterval(window['interval' + n]);
                }
            }, 15);
        }
    }
}