import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast, Toaster } from 'sonner';
import { Search, Upload, Trash2, User, Award, Target, BookOpen, ClipboardCheck, FolderOpen, BarChart3, AlertTriangle, ChevronDown, ChevronUp, X, Calendar, Plus, ArrowUpDown, ArrowUp, ArrowDown, CheckCircle2, Users, Mail, Filter, ChevronRight, HelpCircle, ThumbsUp, Settings } from 'lucide-react';
import * as XLSX from 'xlsx';

const MONTHS_KEY = 'wuhan_team_months';
const ADMINS_KEY = 'wuhan_team_admins';
const LIKE_PREFIX = 'wuhan_team_like_v1_';

const chineseNumberMap = {
  '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
  '六': 6, '七': 7, '八': 8, '九': 9, '十': 10
};

function extractTeamNumber(teamName) {
  const match = teamName.match(/^([一二三四五六七八九十]+)队/);
  if (match) {
    const chineseNum = match[1];
    if (chineseNum.length === 1) {
      return chineseNumberMap[chineseNum] || 999;
    }
    if (chineseNum === '十') return 10;
    if (chineseNum.startsWith('十')) {
      return 10 + (chineseNumberMap[chineseNum[1]] || 0);
    }
    if (chineseNum.endsWith('十')) {
      return (chineseNumberMap[chineseNum[0]] || 0) * 10;
    }
    const parts = chineseNum.split('十');
    if (parts.length === 2) {
      const tens = chineseNumberMap[parts[0]] || 0;
      const ones = chineseNumberMap[parts[1]] || 0;
      return tens * 10 + ones;
    }
  }
  return 999;
}

function getSquadName(groupName) {
  if (!groupName) return '-';
  const match = groupName.match(/^([一二三四五六七八九十]+队)/);
  return match ? match[1] : '-';
}

function getMonthKey(month) {
  return `wuhan_team_data_${month.replace('-', '_')}`;
}

function formatNum(val) {
  if (val === undefined || val === null || val === '') return '-';
  const str = String(val).trim();
  if (str === '' || str === '-') return '-';
  const num = parseFloat(str);
  if (isNaN(num)) return str;
  if (Number.isInteger(num)) return String(num);
  if (num === Math.floor(num)) return String(Math.floor(num));
  return String(num);
}

function formatPercent(val) {
  if (val === undefined || val === null || val === '') return '-';
  const str = String(val).trim();
  if (str === '' || str === '-') return '-';
  const raw = str.replace('%', '').trim();
  if (raw === '') return '-';
  return `${formatNum(raw)}%`;
}

function parseCSV(text) {
  const records = [];
  let row = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const nextCh = text[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (nextCh === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current);
        current = '';
      } else if (ch === '\n' || (ch === '\r' && nextCh === '\n')) {
        row.push(current);
        records.push(row);
        row = [];
        current = '';
        if (ch === '\r') i++;
      } else if (ch !== '\r') {
        current += ch;
      }
    }
  }
  if (current || row.length > 0) {
    row.push(current);
    records.push(row);
  }

  if (records.length < 2) return [];
  const headers = records[0].map(h => h.trim());
  const result = [];
  for (let i = 1; i < records.length; i++) {
    const values = records[i];
    if (values.length === 1 && !values[0]) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (values[idx] || '').trim();
    });
    result.push(obj);
  }
  return result;
}

function groupByName(records, isTotal = false, latestMonth = null) {
  const grouped = {};
  const latestMonthData = {};
  
  if (isTotal && latestMonth) {
    records.forEach(r => {
      const name = r['姓名'];
      const month = r['月份'];
      if (name && month === latestMonth) {
        latestMonthData[name] = {
          email: r['邮箱'] || '',
          groupName: r['组名'] || '',
          leader: r['组长'] || '',
        };
      }
    });
  }
  
  records.forEach(r => {
    const name = r['姓名'];
    if (!name) return;
    if (!grouped[name]) {
      grouped[name] = {
        name,
        email: r['邮箱'] || '',
        groupName: r['组名'] || '',
        squadName: getSquadName(r['组名'] || ''),
        leader: r['组长'] || '',
        projects: [],
        spotChecks: [],
        exams: [],
        exercises: [],
        overallAccuracy: null,
        summary: null,
      };
    }
    const type = (r['记录类型'] || '').trim();
    const remark = (r['备注'] || '').trim();
    if (type === '项目') {
      if (remark === '未参与') return;
      grouped[name].projects.push(r);
    } else if (type === '抽检') {
      grouped[name].spotChecks.push(r);
    } else if (type === '考试') {
      grouped[name].exams.push(r);
    } else if (type === '练习') {
      grouped[name].exercises.push(r);
    } else if (type === '综合准确率') {
      if (!isTotal) {
        grouped[name].overallAccuracy = r;
      }
    } else if (type === '汇总') {
      if (!isTotal) {
        grouped[name].summary = r;
      }
    }
  });
  
  if (isTotal) {
    Object.keys(grouped).forEach(name => {
      const person = grouped[name];
      
      if (latestMonthData[name]) {
        person.email = latestMonthData[name].email;
        person.groupName = latestMonthData[name].groupName;
        person.squadName = getSquadName(latestMonthData[name].groupName);
        person.leader = latestMonthData[name].leader;
      }
      
      let totalItems = 0;
      let totalCorrect = 0;
      person.projects.forEach(proj => {
        const items = parseInt(proj['总条目数'] || '0', 10) || 0;
        const correct = parseInt(proj['正确条目数'] || '0', 10) || 0;
        totalItems += items;
        totalCorrect += correct;
      });
      
      person.spotChecks.forEach(spot => {
        const items = parseInt(spot['总条目数'] || '0', 10) || 0;
        const correct = parseInt(spot['正确条目数'] || '0', 10) || 0;
        totalItems += items;
        totalCorrect += correct;
      });
      
      const accuracy = totalItems > 0 ? (totalCorrect / totalItems * 100) : 0;
      
      person.overallAccuracy = {
        '总条目数': String(totalItems),
        '正确条目数': String(totalCorrect),
        '准确率': `${accuracy.toFixed(2)}%`,
      };
      
      const calcScore = (records) => {
        return records.reduce((sum, r) => {
          let val = 0;
          if (r['实得积分'] !== undefined && r['实得积分'] !== '') {
            val = parseFloat(r['实得积分']) || 0;
          } else if (r['基础积分'] !== undefined && r['基础积分'] !== '') {
            val = parseFloat(r['基础积分']) || 0;
          }
          return sum + val;
        }, 0);
      };
      
      const projectScore = calcScore(person.projects);
      const spotCheckScore = calcScore(person.spotChecks);
      const examScore = calcScore(person.exams);
      const exerciseScore = calcScore(person.exercises);
      const totalScore = projectScore + spotCheckScore + examScore + exerciseScore;
      
      person.summary = {
        '总积分': String(totalScore),
        '排名奖励': '0',
        '排名扣分': '0',
      };
    });
  }
  
  return grouped;
}

function groupByTeam(grouped) {
  const teams = {};
  
  Object.values(grouped).forEach(person => {
    const teamName = person.groupName;
    if (!teamName) return;
    
    if (!teams[teamName]) {
      teams[teamName] = {
        teamName,
        squadName: getSquadName(teamName),
        leader: person.leader,
        members: [],
        projectStats: [],
        spotCheckStats: [],
        examStats: [],
        totalItems: 0,
        totalCorrect: 0,
        avgAccuracy: 0,
        projectAvgScore: 0,
      };
    }
    teams[teamName].members.push(person);
  });

  Object.values(teams).forEach(team => {
    let totalItems = 0;
    let totalCorrect = 0;
    const projectMap = {};
    const spotCheckMap = {};
    const examMap = {};

    team.members.forEach(member => {
      member.projects.forEach(proj => {
        const items = parseInt(proj['总条目数'] || '0', 10) || 0;
        const correct = parseInt(proj['正确条目数'] || '0', 10) || 0;
        totalItems += items;
        totalCorrect += correct;
      });
      
      member.spotChecks.forEach(spot => {
        const items = parseInt(spot['总条目数'] || '0', 10) || 0;
        const correct = parseInt(spot['正确条目数'] || '0', 10) || 0;
        totalItems += items;
        totalCorrect += correct;
      });

      member.projects.forEach(record => {
        const projectName = record['名称'];
        const projectLink = record['链接'] || '';
        if (!projectName) return;

        if (!projectMap[projectName]) {
          projectMap[projectName] = {
            name: projectName,
            link: projectLink,
            participants: [],
            totalScore: 0,
            participantCount: 0,
          };
        }

        const score = parseFloat(record['实得积分'] || record['基础积分'] || '0') || 0;
        projectMap[projectName].participants.push({
          name: member.name,
          score: score,
        });
        projectMap[projectName].totalScore += score;
        projectMap[projectName].participantCount += 1;
      });

      member.spotChecks.forEach(record => {
        const spotCheckName = record['名称'];
        const spotCheckLink = record['链接'] || '';
        if (!spotCheckName) return;

        if (!spotCheckMap[spotCheckName]) {
          spotCheckMap[spotCheckName] = {
            name: spotCheckName,
            link: spotCheckLink,
            participants: [],
            totalScore: 0,
            participantCount: 0,
          };
        }

        const score = parseFloat(record['实得积分'] || record['基础积分'] || '0') || 0;
        spotCheckMap[spotCheckName].participants.push({
          name: member.name,
          score: score,
        });
        spotCheckMap[spotCheckName].totalScore += score;
        spotCheckMap[spotCheckName].participantCount += 1;
      });

      member.exams.forEach(record => {
        const examName = record['名称'];
        const examLink = record['链接'] || '';
        if (!examName) return;

        if (!examMap[examName]) {
          examMap[examName] = {
            name: examName,
            link: examLink,
            participants: [],
            totalScore: 0,
            participantCount: 0,
          };
        }

        const score = parseFloat(record['实得积分'] || record['基础积分'] || '0') || 0;
        examMap[examName].participants.push({
          name: member.name,
          score: score,
        });
        examMap[examName].totalScore += score;
        examMap[examName].participantCount += 1;
      });
    });

    const projectStats = Object.values(projectMap).map(proj => ({
      ...proj,
      avgScore: proj.participantCount > 0 ? proj.totalScore / proj.participantCount : 0,
    }));

    const spotCheckStats = Object.values(spotCheckMap).map(spot => ({
      ...spot,
      avgScore: spot.participantCount > 0 ? spot.totalScore / spot.participantCount : 0,
    }));

    const examStats = Object.values(examMap).map(exam => ({
      ...exam,
      avgScore: exam.participantCount > 0 ? exam.totalScore / exam.participantCount : 0,
    }));

    const projectAvgScore = [...projectStats, ...spotCheckStats, ...examStats].reduce((sum, item) => sum + item.avgScore, 0);

    team.totalItems = totalItems;
    team.totalCorrect = totalCorrect;
    team.avgAccuracy = totalItems > 0 ? (totalCorrect / totalItems * 100) : 0;
    team.projectStats = projectStats;
    team.spotCheckStats = spotCheckStats;
    team.examStats = examStats;
    team.projectAvgScore = projectAvgScore;
  });

  return teams;
}

function calculateTeamRanks(teams) {
  const teamList = Object.values(teams);

  teamList.sort((a, b) => {
    const accDiff = b.avgAccuracy - a.avgAccuracy;
    if (accDiff !== 0) return accDiff;
    return b.totalItems - a.totalItems;
  });

  for (let i = 0; i < teamList.length; i++) {
    if (i > 0) {
      const prev = teamList[i - 1];
      const curr = teamList[i];
      if (prev.avgAccuracy === curr.avgAccuracy && prev.totalItems === curr.totalItems) {
        curr.accuracyRank = prev.accuracyRank;
      } else {
        curr.accuracyRank = i + 1;
      }
    } else {
      teamList[i].accuracyRank = 1;
    }
  }

  teamList.sort((a, b) => {
    const scoreDiff = b.projectAvgScore - a.projectAvgScore;
    if (scoreDiff !== 0) return scoreDiff;
    const accDiff = b.avgAccuracy - a.avgAccuracy;
    if (accDiff !== 0) return accDiff;
    return b.totalItems - a.totalItems;
  });

  for (let i = 0; i < teamList.length; i++) {
    if (i > 0) {
      const prev = teamList[i - 1];
      const curr = teamList[i];
      if (prev.projectAvgScore === curr.projectAvgScore && prev.avgAccuracy === curr.avgAccuracy && prev.totalItems === curr.totalItems) {
        curr.scoreRank = prev.scoreRank;
      } else {
        curr.scoreRank = i + 1;
      }
    } else {
      teamList[i].scoreRank = 1;
    }
  }

  const newTeams = {};
  teamList.forEach(t => newTeams[t.teamName] = t);
  return newTeams;
}

function calculateAllRanks(grouped) {
  const users = Object.values(grouped);

  const getAcc = (u) => {
    const accStr = u.overallAccuracy?.['准确率'] || '0';
    return parseFloat(String(accStr).replace('%', '')) || 0;
  };
  const getItems = (u) => {
    const itemsStr = u.overallAccuracy?.['总条目数'] || '0';
    return parseInt(String(itemsStr), 10) || 0;
  };
  const getScore = (u) => {
    const scoreStr = u.summary?.['总积分'] || '0';
    return parseFloat(String(scoreStr)) || 0;
  };

  users.forEach(u => {
    u.isLeader = (u.name === u.leader);
  });

  const leaders = users.filter(u => u.isLeader);
  const members = users.filter(u => !u.isLeader);

  const rankByAccuracy = (userList, rankKey) => {
    const sorted = [...userList].sort((a, b) => {
      const accDiff = getAcc(b) - getAcc(a);
      if (Math.abs(accDiff) > 0.01) return accDiff;
      return getItems(b) - getItems(a);
    });

    for (let i = 0; i < sorted.length; i++) {
      if (i > 0) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const accDiff = Math.abs(getAcc(prev) - getAcc(curr));
        if (accDiff < 0.01 && getItems(prev) === getItems(curr)) {
          curr[rankKey] = prev[rankKey];
        } else {
          curr[rankKey] = i + 1;
        }
      } else {
        sorted[i][rankKey] = 1;
      }
    }
  };

  const rankByScore = (userList, rankKey) => {
    const sorted = [...userList].sort((a, b) => {
      const scoreDiff = getScore(b) - getScore(a);
      if (Math.abs(scoreDiff) > 0.01) return scoreDiff;
      const accDiff = getAcc(b) - getAcc(a);
      if (Math.abs(accDiff) > 0.01) return accDiff;
      return getItems(b) - getItems(a);
    });

    for (let i = 0; i < sorted.length; i++) {
      if (i > 0) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const scoreDiff = Math.abs(getScore(prev) - getScore(curr));
        const accDiff = Math.abs(getAcc(prev) - getAcc(curr));
        if (scoreDiff < 0.01 && accDiff < 0.01 && getItems(prev) === getItems(curr)) {
          curr[rankKey] = prev[rankKey];
        } else {
          curr[rankKey] = i + 1;
        }
      } else {
        sorted[i][rankKey] = 1;
      }
    }
  };

  rankByAccuracy(users, 'overallProjectRank');
  rankByScore(users, 'overallScoreRank');

  rankByAccuracy(leaders, 'leaderProjectRank');
  rankByScore(leaders, 'leaderScoreRank');

  rankByAccuracy(members, 'memberProjectRank');
  rankByScore(members, 'memberScoreRank');

  const newGrouped = {};
  users.forEach(u => newGrouped[u.name] = u);
  return newGrouped;
}

function StatCard({ icon: Icon, label, value, subValue, color }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-white border border-gray-100 shadow-sm">
      <div className={`p-2 rounded-md ${color}`}>
        <Icon size={18} className="text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-xs text-gray-500 whitespace-nowrap overflow-hidden text-ellipsis">{label}</div>
        <div className="text-base font-semibold text-gray-900 truncate">{value || '-'}</div>
        {subValue && <div className="text-xs text-gray-400 truncate">{subValue}</div>}
      </div>
    </div>
  );
}

function RecordSection({ title, icon: Icon, records, columns, colorClass }) {
  const [open, setOpen] = useState(true);
  if (!records || records.length === 0) return null;
  return (
    <div className="border border-gray-100 rounded-lg overflow-hidden bg-white shadow-sm">
      <button
        className="w-full flex items-center justify-between px-4 py-2.5 bg-gray-50 hover:bg-gray-100 transition-colors"
        onClick={() => setOpen(!open)}
      >
        <div className="flex items-center gap-2">
          <Icon size={16} className={colorClass} />
          <span className="font-medium text-sm text-gray-800">{title}</span>
          <span className="text-xs text-gray-400">({records.length})</span>
        </div>
        {open ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
      </button>
      {open && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50/50">
                {columns.map(col => (
                  <TableHead key={col.key} className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">{col.label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((r, idx) => (
                <TableRow key={idx} className="hover:bg-blue-50/30">
                  {columns.map(col => (
                    <TableCell key={col.key} className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">
                      {col.render ? col.render(r[col.key], r) : (formatNum(r[col.key]))}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function TeamDetail({ team, onSelectPerson, currentMonth }) {
  const [expandedProjects, setExpandedProjects] = useState({});
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

  if (!team) return null;

  const toggleProject = (projectName) => {
    setExpandedProjects(prev => ({
      ...prev,
      [projectName]: !prev[projectName]
    }));
  };

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  const getSortedMembers = () => {
    if (!sortConfig.key) return team.members;

    const sorted = [...team.members].sort((a, b) => {
      let aVal, bVal;

      switch (sortConfig.key) {
        case 'name':
          aVal = a.name;
          bVal = b.name;
          break;
        case 'totalItems':
          aVal = parseInt(a.overallAccuracy?.['总条目数'] || '0', 10);
          bVal = parseInt(b.overallAccuracy?.['总条目数'] || '0', 10);
          break;
        case 'correctItems':
          aVal = parseInt(a.overallAccuracy?.['正确条目数'] || '0', 10);
          bVal = parseInt(b.overallAccuracy?.['正确条目数'] || '0', 10);
          break;
        case 'accuracy':
          aVal = parseFloat((a.overallAccuracy?.['准确率'] || '0').replace('%', ''));
          bVal = parseFloat((b.overallAccuracy?.['准确率'] || '0').replace('%', ''));
          break;
        case 'score':
          aVal = parseFloat(a.summary?.['总积分'] || '0');
          bVal = parseFloat(b.summary?.['总积分'] || '0');
          break;
        case 'rank':
          aVal = a.projectRank;
          bVal = b.projectRank;
          break;
        default:
          return 0;
      }

      if (typeof aVal === 'string') {
        return sortConfig.direction === 'asc' 
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      }

      return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });

    return sorted;
  };

  const SortIcon = ({ columnKey }) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpDown size={12} className="text-gray-400" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUp size={12} className="text-blue-600" />
      : <ArrowDown size={12} className="text-blue-600" />;
  };

  const renderProjectTable = (stats, title, iconComponent, colorClass, expandKey) => {
    if (stats.length === 0) return null;
    return (
      <div className="border border-gray-100 rounded-lg overflow-hidden bg-white shadow-sm">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
          <div className="flex items-center gap-2">
            {iconComponent}
            <span className="font-medium text-sm text-gray-800">{title}</span>
            <span className="text-xs text-gray-400">({stats.length})</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50/50">
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">名称</TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">组总积分</TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">参与人数</TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">平均积分</TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.map((item, idx) => (
                <React.Fragment key={idx}>
                  <TableRow className="hover:bg-blue-50/30">
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">
                      {item.link ? (
                        <a href={item.link} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                          {item.name}
                        </a>
                      ) : (
                        item.name
                      )}
                    </TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-blue-600 font-medium">{formatNum(item.totalScore.toFixed(2))}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{item.participantCount}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-emerald-600 font-semibold">{formatNum(item.avgScore.toFixed(2))}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">
                      <button
                        onClick={() => toggleProject(expandKey + item.name)}
                        className="text-blue-600 hover:underline flex items-center gap-1"
                      >
                        {expandedProjects[expandKey + item.name] ? (
                          <>
                            <ChevronUp size={14} />
                            <span>收起</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown size={14} />
                            <span>查看参与人</span>
                          </>
                        )}
                      </button>
                    </TableCell>
                  </TableRow>
                  {expandedProjects[expandKey + item.name] && (
                    <TableRow>
                      <TableCell colSpan={5} className="bg-gray-50/50 px-6 py-3">
                        <div className="text-xs text-gray-600 mb-2 font-medium">参与成员：</div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                          {item.participants.map((p, pidx) => (
                            <button
                              key={pidx}
                              onClick={() => onSelectPerson(p.name)}
                              className="flex items-center justify-between bg-white px-3 py-1.5 rounded border border-gray-100 hover:bg-blue-50 hover:border-blue-300 transition-colors"
                            >
                              <span className="text-xs text-blue-600 hover:underline font-medium">{p.name}</span>
                              <span className="text-xs text-gray-600 font-medium">{formatNum(p.score)}</span>
                            </button>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl border border-purple-100">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-gray-900">{team.teamName}</h2>
            <span className="px-2 py-0.5 bg-purple-100 text-purple-700 text-xs rounded-full font-medium">{currentMonth}</span>
          </div>
          <div className="flex items-center gap-3 text-sm text-gray-600 mt-0.5">
            <span>组长: </span>
            <button
              onClick={() => onSelectPerson(team.leader)}
              className="text-blue-600 hover:underline font-medium"
            >
              {team.leader}
            </button>
            <span className="text-gray-300">|</span>
            <span>{team.members.length} 名成员</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        <StatCard icon={BarChart3} label="组平均准确率" value={`${formatNum(team.avgAccuracy.toFixed(2))}%`} color="bg-emerald-500" />
        <StatCard icon={Award} label="项目平均积分" value={formatNum(team.projectAvgScore.toFixed(2))} color="bg-blue-500" />
        <StatCard icon={Target} label="准确率排名" value={`第 ${team.accuracyRank} 名`} color="bg-violet-500" />
        <StatCard icon={Award} label="积分排名" value={`第 ${team.scoreRank} 名`} color="bg-indigo-500" />
        <StatCard icon={BookOpen} label="总做题数" value={formatNum(team.totalItems)} color="bg-amber-500" />
      </div>

      {renderProjectTable(team.projectStats, '全检项目统计', <FolderOpen size={16} className="text-blue-500" />, 'text-blue-500', 'project_')}
      {renderProjectTable(team.spotCheckStats, '抽检项目统计', <CheckCircle2 size={16} className="text-purple-500" />, 'text-purple-500', 'spotcheck_')}
      {renderProjectTable(team.examStats, '考试统计', <ClipboardCheck size={16} className="text-emerald-500" />, 'text-emerald-500', 'exam_')}

      <div className="border border-gray-100 rounded-lg overflow-hidden bg-white shadow-sm">
        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <User size={16} className="text-blue-500" />
            <span className="font-medium text-sm text-gray-800">成员贡献</span>
            <span className="text-xs text-gray-400">({team.members.length})</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50/50">
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('name')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>姓名</span>
                    <SortIcon columnKey="name" />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('totalItems')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>总条目数</span>
                    <SortIcon columnKey="totalItems" />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('correctItems')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>正确条目数</span>
                    <SortIcon columnKey="correctItems" />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('accuracy')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>准确率</span>
                    <SortIcon columnKey="accuracy" />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('score')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>总积分</span>
                    <SortIcon columnKey="score" />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('rank')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>个人排名</span>
                    <SortIcon columnKey="rank" />
                  </button>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {getSortedMembers().map((member, idx) => {
                const items = formatNum(member.overallAccuracy?.['总条目数']);
                const correct = formatNum(member.overallAccuracy?.['正确条目数']);
                const accuracy = formatPercent(member.overallAccuracy?.['准确率']);
                const score = formatNum(member.summary?.['总积分']);
                return (
                  <TableRow key={idx} className="hover:bg-blue-50/30">
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">
                      <button
                        onClick={() => onSelectPerson(member.name)}
                        className="text-blue-600 hover:underline"
                      >
                        {member.name}
                      </button>
                    </TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{items}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{correct}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-emerald-600 font-medium">{accuracy}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-blue-600 font-medium">{score}</TableCell>
                    <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">
                      准确率第{member.projectRank}名 / 积分第{member.scoreRank}名
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

function PersonDetail({ person, onSelectPerson, onSelectTeam, currentMonth, avatar, infoflowLink, likesCount, likedTodayByMe, onToggleLike, isAdmin }) {
  if (!person) return null;

  const totalScore = formatNum(person.summary?.['总积分']);
  const rankBonus = formatNum(person.summary?.['排名奖励']);
  const rankDeduction = formatNum(person.summary?.['排名扣分']);
  const accuracy = formatPercent(person.overallAccuracy?.['准确率']);

  const projectColumns = [
    { key: '名称', label: '项目名称', render: (val, r) => r['链接'] ? <a href={r['链接']} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{val}</a> : val },
    { key: '总条目数', label: '总条目' },
    { key: '正确条目数', label: '正确条目' },
    { key: '准确率', label: '准确率', render: (val) => formatPercent(val) },
    { key: '基础积分', label: '基础积分' },
    { key: '严重错误扣分', label: '严重扣分' },
    { key: '实得积分', label: '实得积分' },
  ];

  const spotCheckColumns = [
    { key: '名称', label: '项目名称', render: (val, r) => r['链接'] ? <a href={r['链接']} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{val}</a> : val },
    { key: '总条目数', label: '总条目' },
    { key: '正确条目数', label: '正确条目' },
    { key: '准确率', label: '准确率', render: (val) => formatPercent(val) },
    { key: '基础积分', label: '基础积分' },
    { key: '严重错误扣分', label: '严重扣分' },
    { key: '实得积分', label: '实得积分' },
  ];

  const examColumns = [
    { key: '名称', label: '考试名称', render: (val, r) => r['链接'] ? <a href={r['链接']} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{val}</a> : val },
    { key: '准确率', label: '准确率', render: (val) => formatPercent(val) },
    { key: '基础积分', label: '积分' },
  ];

  const exerciseColumns = [
    { key: '名称', label: '练习名称', render: (val, r) => r['链接'] ? <a href={r['链接']} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{val}</a> : val },
    { key: '准确率', label: '准确率', render: (val) => formatPercent(val) },
    { key: '基础积分', label: '积分' },
  ];

  const calcTotal = (records) => {
    return records.reduce((sum, r) => {
      let val = 0;
      if (r['实得积分'] !== undefined && r['实得积分'] !== '') {
        val = parseFloat(r['实得积分']) || 0;
      } else if (r['基础积分'] !== undefined && r['基础积分'] !== '') {
        val = parseFloat(r['基础积分']) || 0;
      }
      return sum + val;
    }, 0);
  };

  const projectScore = calcTotal(person.projects);
  const spotCheckScore = calcTotal(person.spotChecks);
  const examScore = calcTotal(person.exams);
  const exerciseScore = calcTotal(person.exercises);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 p-4 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl border border-blue-100 relative">
        <div className="absolute top-4 right-4">
          <button
            onClick={(e) => onToggleLike(person.name, e)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all shadow-sm border ${
              likedTodayByMe
                ? 'text-pink-600 bg-pink-50 border-pink-200 hover:bg-pink-100'
                : isAdmin
                  ? 'text-gray-500 bg-white border-gray-200 hover:text-pink-500 hover:border-pink-200 hover:bg-pink-50'
                  : 'text-gray-500 bg-gray-50 border-gray-200 cursor-default'
            }`}
            title={isAdmin ? (likedTodayByMe ? '取消点赞' : '点赞') : '被赞数'}
          >
            <ThumbsUp size={16} className={likedTodayByMe ? 'fill-current' : ''} />
            <span>{likesCount}</span>
          </button>
        </div>

        {infoflowLink ? (
          <a
            href={infoflowLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-shrink-0 group relative"
            title="点击打开如流聊天"
          >
            {avatar ? (
              <img 
                src={avatar} 
                alt={person.name}
                className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-md group-hover:border-blue-400 transition-all"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-blue-500 flex items-center justify-center border-2 border-white shadow-md group-hover:border-blue-400 group-hover:bg-blue-600 transition-all">
                <User size={24} className="text-white" />
              </div>
            )}
            <div className="absolute inset-0 rounded-full bg-blue-500/0 group-hover:bg-blue-500/10 transition-all" />
          </a>
        ) : (
          <>
            {avatar ? (
              <img 
                src={avatar} 
                alt={person.name}
                className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-md flex-shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-blue-500 flex items-center justify-center border-2 border-white shadow-md flex-shrink-0">
                <User size={24} className="text-white" />
              </div>
            )}
          </>
        )}
        <div className="flex-1 pr-20">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-gray-900">{person.name}</h2>
            <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-full font-medium">{currentMonth}</span>
            {person.isLeader && <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-xs rounded-full font-medium">组长</span>}
          </div>
          <div className="flex flex-col gap-1 text-sm text-gray-600 mt-0.5">
            <div className="flex items-center gap-3">
              <button
                onClick={() => onSelectTeam(person.groupName)}
                className="text-blue-600 hover:underline font-medium"
              >
                {person.groupName}
              </button>
              <span className="text-gray-300">|</span>
              <span>组长: </span>
              <button
                onClick={() => onSelectPerson(person.leader)}
                className="text-blue-600 hover:underline font-medium"
              >
                {person.leader}
              </button>
            </div>
            {person.email && (
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span>邮箱:</span>
                <span className="font-mono">{person.email}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        <StatCard icon={BarChart3} label="项目准确率" value={accuracy} color="bg-emerald-500" />
        <StatCard icon={Award} label="总积分" value={totalScore} color="bg-blue-500" />
        <StatCard 
          icon={Target} 
          label={`准确率·${person.rankLabel}`} 
          value={`第 ${person.projectRank} 名`} 
          color="bg-violet-500" 
        />
        <StatCard 
          icon={Award} 
          label={`积分·${person.rankLabel}`} 
          value={`第 ${person.scoreRank} 名`} 
          color="bg-indigo-500" 
        />
        <StatCard icon={AlertTriangle} label="排名奖/扣" value={`${rankBonus} / ${rankDeduction}`} color="bg-amber-500" />
      </div>

      <RecordSection
        title="全检项目记录"
        icon={FolderOpen}
        records={person.projects}
        columns={projectColumns}
        colorClass="text-blue-500"
      />

      <RecordSection
        title="抽检项目记录"
        icon={CheckCircle2}
        records={person.spotChecks}
        columns={spotCheckColumns}
        colorClass="text-purple-500"
      />

      <RecordSection
        title="考试记录"
        icon={ClipboardCheck}
        records={person.exams}
        columns={examColumns}
        colorClass="text-emerald-500"
      />

      <RecordSection
        title="练习记录"
        icon={BookOpen}
        records={person.exercises}
        columns={exerciseColumns}
        colorClass="text-violet-500"
      />

      {person.overallAccuracy && (
        <div className="border border-gray-100 rounded-lg p-4 bg-white shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <BarChart3 size={16} className="text-emerald-500" />
            <span className="font-medium text-sm text-gray-800">项目准确率</span>
          </div>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <span className="text-gray-500 text-xs">总条目</span>
              <div className="font-semibold">{formatNum(person.overallAccuracy['总条目数'])}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">正确条目</span>
              <div className="font-semibold">{formatNum(person.overallAccuracy['正确条目数'])}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">准确率</span>
              <div className="font-semibold text-emerald-600">{formatPercent(person.overallAccuracy['准确率'])}</div>
            </div>
          </div>
        </div>
      )}

      {person.summary && (
        <div className="border border-gray-100 rounded-lg p-4 bg-white shadow-sm">
          <div className="flex items-center gap-2 mb-2">
            <Award size={16} className="text-blue-500" />
            <span className="font-medium text-sm text-gray-800">积分汇总</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-7 gap-4 text-sm">
            <div>
              <span className="text-gray-500 text-xs">全检积分</span>
              <div className="font-semibold">{formatNum(projectScore)}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">抽检积分</span>
              <div className="font-semibold">{formatNum(spotCheckScore)}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">考试积分</span>
              <div className="font-semibold">{formatNum(examScore)}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">练习积分</span>
              <div className="font-semibold">{formatNum(exerciseScore)}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">排名奖励</span>
              <div className="font-semibold text-emerald-500">{rankBonus}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">排名扣分</span>
              <div className="font-semibold text-red-500">{rankDeduction}</div>
            </div>
            <div>
              <span className="text-gray-500 text-xs">总积分</span>
              <div className="font-bold text-blue-600 text-base">{totalScore}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TeamBubble({ team, isSelected, isExpanded, onToggle, onClick }) {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 p-3 rounded-xl border transition-all duration-200 ${
      isSelected 
        ? 'border-purple-500 bg-gradient-to-r from-purple-50 to-pink-50 shadow-md' 
        : 'border-gray-200 bg-white hover:border-purple-300 hover:shadow-sm'
    }`}>
      <div className="flex items-center gap-3 flex-1">
        <button 
          onClick={(e) => { e.stopPropagation(); onToggle(); }} 
          className="p-1.5 hover:bg-purple-100 rounded-md text-gray-500 hover:text-purple-600 transition-colors flex-shrink-0"
          title={isExpanded ? '收起成员' : '展开成员'}
        >
          {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </button>
        <div 
          className="flex items-center gap-3 cursor-pointer flex-1 min-w-0"
          onClick={onClick}
        >
          <div className={`p-2 rounded-lg flex-shrink-0 ${isSelected ? 'bg-purple-500 text-white' : 'bg-purple-100 text-purple-600'} transition-colors`}>
            <Users size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-gray-900 text-sm truncate">{team.teamName}</h3>
              <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded-full flex-shrink-0">{team.members.length}人</span>
            </div>
            <div className="text-xs text-gray-500 mt-0.5 truncate">组长: {team.leader}</div>
          </div>
        </div>
      </div>
      
      <div 
        className="flex items-center gap-4 sm:gap-8 pl-12 sm:pl-4 pr-2 cursor-pointer flex-shrink-0"
        onClick={onClick}
      >
        <div className="text-left sm:text-right">
          <div className="text-[10px] text-gray-400 mb-0.5">平均准确率</div>
          <div className="font-semibold text-emerald-600 text-sm">{formatNum(team.avgAccuracy.toFixed(2))}%</div>
        </div>
        <div className="w-px h-8 bg-gray-200 hidden sm:block"></div>
        <div className="text-left sm:text-right">
          <div className="text-[10px] text-gray-400 mb-0.5">平均积分</div>
          <div className="font-semibold text-blue-600 text-sm">{formatNum(team.projectAvgScore.toFixed(2))}</div>
        </div>
        <div className="w-px h-8 bg-gray-200 hidden sm:block"></div>
        <div className="text-left sm:text-right">
          <div className="text-[10px] text-gray-400 mb-0.5">组排名</div>
          <div className="font-bold text-purple-600 text-sm">#{team.accuracyRank}</div>
        </div>
      </div>
    </div>
  );
}

function getLikeBorderColor(likesCount) {
  if (likesCount >= 50) return 'border-red-500';
  if (likesCount >= 35) return 'border-orange-500';
  if (likesCount >= 20) return 'border-purple-500';
  if (likesCount >= 10) return 'border-blue-500';
  if (likesCount >= 5) return 'border-green-500';
  return 'border-blue-200';
}

function getLikeStyles(likesCount) {
  if (likesCount >= 50) {
    return {
      bg: 'from-red-50/80 to-pink-50/80',
      iconColor: 'text-red-500',
      shadow: 'shadow-red-200/50'
    };
  }
  if (likesCount >= 35) {
    return {
      bg: 'from-orange-50/80 to-amber-50/80',
      iconColor: 'text-orange-500',
      shadow: 'shadow-orange-200/50'
    };
  }
  if (likesCount >= 20) {
    return {
      bg: 'from-purple-50/80 to-violet-50/80',
      iconColor: 'text-purple-500',
      shadow: 'shadow-purple-200/50'
    };
  }
  if (likesCount >= 10) {
    return {
      bg: 'from-blue-50/80 to-cyan-50/80',
      iconColor: 'text-blue-500',
      shadow: 'shadow-blue-200/50'
    };
  }
  if (likesCount >= 5) {
    return {
      bg: 'from-green-50/80 to-emerald-50/80',
      iconColor: 'text-green-500',
      shadow: 'shadow-green-200/50'
    };
  }
  return {
    bg: 'from-white to-white',
    iconColor: 'text-gray-400',
    shadow: ''
  };
}

function PersonBubble({ person, isSelected, onClick, avatar, infoflowLink, likesCount, likedTodayByMe, onToggleLike, isAdmin }) {
  const accuracy = formatPercent(person.overallAccuracy?.['准确率']);
  const score = formatNum(person.summary?.['总积分']);
  
  const handleAvatarClick = (e) => {
    if (infoflowLink) {
      e.stopPropagation();
      window.open(infoflowLink, '_blank');
    }
  };
  
  const borderColor = isSelected ? 'border-blue-500' : getLikeBorderColor(likesCount);
  const likeStyles = getLikeStyles(likesCount);
  
  return (
    <button
      onClick={onClick}
      className={`group relative p-3 rounded-lg border-2 transition-all duration-200 hover:shadow-md ${borderColor} ${likeStyles.shadow} ${
        isSelected
          ? 'bg-gradient-to-br from-blue-50 to-indigo-50 shadow-md'
          : `bg-gradient-to-br ${likeStyles.bg} hover:border-opacity-80`
      }`}
    >
      <div className="flex items-start gap-3">
        <div 
          onClick={handleAvatarClick}
          className={`flex-shrink-0 ${infoflowLink ? 'cursor-pointer' : ''}`}
          title={infoflowLink ? '点击打开如流聊天' : ''}
        >
          {avatar ? (
            <img 
              src={avatar} 
              alt={person.name}
              className={`w-12 h-12 rounded-full object-cover border-2 shadow-md transition-all ${
                infoflowLink 
                  ? 'border-white hover:border-blue-400 hover:shadow-lg' 
                  : 'border-white'
              }`}
            />
          ) : (
            <div className={`w-12 h-12 rounded-full flex items-center justify-center border-2 shadow-md transition-all ${
              isSelected ? 'bg-blue-500 border-white' : 'bg-blue-100 border-white group-hover:bg-blue-200'
            } ${infoflowLink ? 'hover:border-blue-400 hover:shadow-lg' : ''}`}>
              <User size={24} className={isSelected ? 'text-white' : 'text-blue-600'} />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm text-gray-900 truncate mb-1 text-left flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 truncate">
              <span className="truncate">{person.name}</span>
              {person.isLeader && <span className="px-1 py-0.5 bg-amber-100 text-amber-700 text-[10px] rounded flex-shrink-0">组长</span>}
            </div>
            <div
              onClick={(e) => onToggleLike(person.name, e)}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-xs transition-colors flex-shrink-0 ${
                likedTodayByMe
                  ? 'text-pink-600 bg-pink-50 hover:bg-pink-100'
                  : isAdmin
                    ? `${likeStyles.iconColor} hover:text-pink-500 hover:bg-pink-50`
                    : `${likeStyles.iconColor} cursor-default`
              }`}
              title={isAdmin ? (likedTodayByMe ? '取消点赞' : '点赞') : '被赞数'}
            >
              <ThumbsUp size={12} className={likedTodayByMe ? 'fill-current' : ''} />
              <span className="font-semibold">{likesCount}</span>
            </div>
          </div>
          {person.email && (
            <div className="flex items-center gap-1 text-xs text-gray-500 mb-2 text-left">
              <Mail size={10} />
              <span className="truncate font-mono">{person.email}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs">
              <span className="text-gray-400 text-xs">准确率</span>
              <div className="font-semibold text-emerald-600 text-xs">{accuracy}</div>
            </div>
            <div className="text-xs">
              <span className="text-gray-400 text-xs">积分</span>
              <div className="font-semibold text-blue-600 text-xs">{score}</div>
            </div>
            <div className="text-xs">
              <span className="text-gray-400 text-xs">排名</span>
              <div className="font-semibold text-indigo-600 text-xs">#{person.projectRank}</div>
            </div>
          </div>
        </div>
      </div>
    </button>
  );
}

function ScoreStatsView({ grouped, onSelectPerson }) {
  const [sortConfig, setSortConfig] = useState({ key: 'totalScore', direction: 'desc' });
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterSquad, setFilterSquad] = useState('all');

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'desc' };
    });
  };

  const calcTotal = (records) => {
    return records.reduce((sum, r) => {
      let val = 0;
      if (r['实得积分'] !== undefined && r['实得积分'] !== '') {
        val = parseFloat(r['实得积分']) || 0;
      } else if (r['基础积分'] !== undefined && r['基础积分'] !== '') {
        val = parseFloat(r['基础积分']) || 0;
      }
      return sum + val;
    }, 0);
  };

  const getSortedPersons = () => {
    const persons = Object.values(grouped).map(person => {
      const exerciseScore = calcTotal(person.exercises);
      const examScore = calcTotal(person.exams);
      const projectScore = calcTotal(person.projects) + calcTotal(person.spotChecks);
      const rankBonus = parseFloat(person.summary?.['排名奖励'] || '0');
      const rankDeduction = parseFloat(person.summary?.['排名扣分'] || '0');
      const totalScore = parseFloat(person.summary?.['总积分'] || '0');
      const accuracy = parseFloat((person.overallAccuracy?.['准确率'] || '0').replace('%', ''));
      const totalItems = parseInt(person.overallAccuracy?.['总条目数'] || '0', 10);

      return {
        ...person,
        exerciseScore,
        examScore,
        projectScore,
        rankBonus,
        rankDeduction,
        totalScore,
        accuracy,
        totalItems
      };
    });

    const filtered = persons.filter(person => {
      if (filterSquad !== 'all' && person.squadName !== filterSquad) return false;
      if (filterTeam !== 'all' && person.groupName !== filterTeam) return false;
      if (searchTerm) {
        const searchLower = searchTerm.toLowerCase();
        const nameMatch = person.name.toLowerCase().includes(searchLower);
        const emailMatch = person.email && person.email.toLowerCase().includes(searchLower);
        return nameMatch || emailMatch;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      let aVal = a[sortConfig.key];
      let bVal = b[sortConfig.key];

      if (sortConfig.key === 'name' || sortConfig.key === 'groupName' || sortConfig.key === 'squadName') {
        return sortConfig.direction === 'asc' ? String(aVal).localeCompare(String(bVal)) : String(bVal).localeCompare(String(aVal));
      }

      if (sortConfig.key === 'totalScore') {
        if (a.totalScore !== b.totalScore) {
          return sortConfig.direction === 'asc' ? a.totalScore - b.totalScore : b.totalScore - a.totalScore;
        }
        if (a.accuracy !== b.accuracy) {
          return sortConfig.direction === 'asc' ? a.accuracy - b.accuracy : b.accuracy - a.accuracy;
        }
        return sortConfig.direction === 'asc' ? a.totalItems - b.totalItems : b.totalItems - a.totalItems;
      }

      if (aVal !== bVal) {
        return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
      }
      return 0;
    });
  };

  const SortIcon = ({ columnKey }) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpDown size={12} className="text-gray-400" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUp size={12} className="text-blue-600" />
      : <ArrowDown size={12} className="text-blue-600" />;
  };

  const sortedPersons = getSortedPersons();
  const allTeams = [...new Set(Object.values(grouped).map(p => p.groupName))].sort();
  const allSquads = [...new Set(Object.values(grouped).map(p => p.squadName).filter(s => s !== '-'))].sort((a, b) => extractTeamNumber(a) - extractTeamNumber(b));

  const displayTeams = filterSquad === 'all' ? allTeams : allTeams.filter(t => getSquadName(t) === filterSquad);

  const handleSquadChange = (val) => {
    setFilterSquad(val);
    if (val !== 'all' && filterTeam !== 'all' && getSquadName(filterTeam) !== val) {
      setFilterTeam('all');
    }
  };

  const handleTeamChange = (val) => {
    setFilterTeam(val);
    if (val !== 'all') {
      setFilterSquad(getSquadName(val));
    }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center gap-2 mb-4">
        <Award size={18} className="text-blue-600" />
        <h2 className="text-base font-bold text-gray-900">积分排行榜</h2>
        <span className="text-xs text-gray-400">({sortedPersons.length}人)</span>
        <button onClick={() => setHelpOpen(!helpOpen)} className={`p-1 rounded transition-colors ${helpOpen ? 'bg-blue-100 text-blue-600' : 'hover:bg-gray-100 text-gray-400'}`} title="查看帮助">
          <HelpCircle size={16} />
        </button>
      </div>
      {helpOpen && (
        <div className="mb-4 p-4 bg-blue-50/50 border border-blue-100 rounded-lg relative animate-in fade-in slide-in-from-top-2 duration-200">
          <button onClick={() => setHelpOpen(false)} className="absolute top-3 right-3 text-gray-400 hover:text-gray-600">
            <X size={16} />
          </button>
          <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
            <HelpCircle size={16} className="text-blue-600" />
            积分排行榜 - 计算说明
          </h3>
          <div className="space-y-4 text-sm text-gray-700">
            <p className="font-medium">积分由以下几部分组成：</p>
            <div className="space-y-3 pl-4">
              <div>
                <p className="font-medium text-blue-600">1. 练习积分</p>
                <p className="text-gray-600">所有练习记录的实得积分之和</p>
              </div>
              <div>
                <p className="font-medium text-emerald-600">2. 考试积分</p>
                <p className="text-gray-600">所有考试记录的基础积分之和</p>
              </div>
              <div>
                <p className="font-medium text-purple-600">3. 项目积分</p>
                <p className="text-gray-600">所有全检项目和抽检项目的实得积分之和（基础积分 - 严重错误扣分）</p>
              </div>
              <div>
                <p className="font-medium text-amber-600">4. 排名奖励/扣分</p>
                <p className="text-gray-600">根据排名获得的额外奖励或扣分</p>
              </div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-blue-100 space-y-2">
              <p className="font-medium text-blue-700">【总积分】 = 练习积分 + 考试积分 + 项目积分 + 排名奖励 - 排名扣分</p>
              <p className="font-medium text-blue-700 mt-3">【排名规则】</p>
              <ul className="list-disc pl-6 space-y-1 text-gray-600">
                <li>首先按照总积分排序（积分高的排前面）</li>
                <li>积分相同时，按照准确率排序（准确率高的排前面）</li>
                <li>准确率也相同时，按照做题数排序（做题多的排前面）</li>
              </ul>
            </div>
          </div>
        </div>
      )}
        <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <Input
            placeholder="搜索姓名或邮箱..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 pr-9 h-9 text-sm"
          />
          {searchTerm && (
            <button
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              onClick={() => setSearchTerm('')}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <Select value={filterSquad} onValueChange={handleSquadChange}>
          <SelectTrigger className="w-32 h-9 text-sm">
            <SelectValue placeholder="筛选队名" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-sm">全部队伍</SelectItem>
            {allSquads.map(squad => (
              <SelectItem key={squad} value={squad} className="text-sm">
                {squad}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterTeam} onValueChange={handleTeamChange}>
          <SelectTrigger className="w-48 h-9 text-sm">
            <SelectValue placeholder="筛选小组" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-sm">全部小组</SelectItem>
            {displayTeams.map(teamName => (
              <SelectItem key={teamName} value={teamName} className="text-sm">
                {teamName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(searchTerm || filterTeam !== 'all' || filterSquad !== 'all') && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchTerm('');
              setFilterTeam('all');
              setFilterSquad('all');
            }}
            className="gap-1.5 text-xs h-9"
          >
            <X size={14} />
            清空筛选
          </Button>
        )}
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50/50">
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">排名</TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('name')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>姓名</span><SortIcon columnKey="name" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('squadName')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>队名</span><SortIcon columnKey="squadName" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('groupName')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>组名</span><SortIcon columnKey="groupName" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('exerciseScore')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>练习积分</span><SortIcon columnKey="exerciseScore" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('examScore')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>考试积分</span><SortIcon columnKey="examScore" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('projectScore')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>项目积分</span><SortIcon columnKey="projectScore" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('rankBonus')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>排名奖励</span><SortIcon columnKey="rankBonus" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('rankDeduction')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>排名扣分</span><SortIcon columnKey="rankDeduction" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('totalScore')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>总积分</span><SortIcon columnKey="totalScore" />
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedPersons.map((person, idx) => (
              <TableRow key={person.name} className="hover:bg-blue-50/30">
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">
                  {person.scoreRank}
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap font-medium">
                  <button onClick={() => onSelectPerson(person.name)} className="text-blue-600 hover:underline flex items-center gap-1">
                    {person.name}
                    {person.isLeader && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 text-xs rounded">组长</span>}
                  </button>
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{person.squadName}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{person.groupName}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{formatNum(person.exerciseScore)}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{formatNum(person.examScore)}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{formatNum(person.projectScore)}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-emerald-600">{formatNum(person.rankBonus)}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-red-600">{formatNum(person.rankDeduction)}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-blue-600 font-semibold">{formatNum(person.totalScore)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function TeamScoreRankView({ teams, onSelectTeam, onSelectPerson }) {
  const [sortConfig, setSortConfig] = useState({ key: 'avgScore', direction: 'desc' });
  const [helpOpen, setHelpOpen] = useState(false);

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'desc' };
    });
  };

  const getTeamScoreStats = () => {
    const teamList = Object.values(teams).map(team => {
      const projectStats = [...team.projectStats, ...team.spotCheckStats];
      const examStats = team.examStats;
      
      const projectAvgScoreSum = projectStats.reduce((sum, proj) => sum + proj.avgScore, 0);
      const examAvgScoreSum = examStats.reduce((sum, exam) => sum + exam.avgScore, 0);
      const avgScore = projectAvgScoreSum + examAvgScoreSum;
      
      return {
        teamName: team.teamName,
        leader: team.leader,
        avgScore: avgScore
      };
    });

    return teamList.sort((a, b) => {
      let aVal, bVal;
      switch (sortConfig.key) {
        case 'teamName': aVal = a.teamName; bVal = b.teamName; break;
        case 'leader': aVal = a.leader; bVal = b.leader; break;
        case 'avgScore': aVal = a.avgScore; bVal = b.avgScore; break;
        default: return 0;
      }
      if (typeof aVal === 'string') {
        return sortConfig.direction === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });
  };

  const SortIcon = ({ columnKey }) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpDown size={12} className="text-gray-400" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUp size={12} className="text-blue-600" />
      : <ArrowDown size={12} className="text-blue-600" />;
  };

  const teamStats = getTeamScoreStats();

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center gap-2 mb-4">
        <Award size={18} className="text-purple-600" />
        <h2 className="text-base font-bold text-gray-900">组项目平均积分排行榜</h2>
        <span className="text-xs text-gray-400">({teamStats.length}个组)</span>
        <button onClick={() => setHelpOpen(!helpOpen)} className={`p-1 rounded transition-colors ${helpOpen ? 'bg-purple-100 text-purple-600' : 'hover:bg-gray-100 text-gray-400'}`} title="查看帮助">
          <HelpCircle size={16} />
        </button>
      </div>
      {helpOpen && (
        <div className="mb-4 p-4 bg-purple-50/50 border border-purple-100 rounded-lg relative animate-in fade-in slide-in-from-top-2 duration-200">
          <button onClick={() => setHelpOpen(false)} className="absolute top-3 right-3 text-gray-400 hover:text-gray-600">
            <X size={16} />
          </button>
          <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
            <HelpCircle size={16} className="text-purple-600" />
            组项目平均积分排行榜 - 计算说明
          </h3>
          <div className="space-y-4 text-sm text-gray-700">
            <p className="font-medium">组平均积分的计算方式：</p>
            <div className="space-y-3 pl-4">
              <p>1. 统计该组所有成员参与的<strong>全检项目</strong>、<strong>抽检项目</strong>和<strong>考试</strong></p>
              <p>2. 计算每个项目/考试的<strong>平均积分</strong>（该项目总积分 / 参与人数）</p>
              <p>3. 将所有项目和考试的平均积分<strong>相加</strong>，得到组平均积分</p>
            </div>
            <div className="bg-white p-4 rounded-lg border border-purple-100">
              <p className="font-medium mb-2">举例：</p>
              <p className="mb-2">一队二组四月参与了：</p>
              <ul className="list-disc pl-6 space-y-1">
                <li>项目1：组内成员总积分30分，5人参与，平均积分 = 30/5 = 3分</li>
                <li>项目2：组内成员总积分37.1分，10人参与，平均积分 = 37.1/10 = 3.71分</li>
                <li>考试1：组内成员总积分2分，10人参与，平均积分 = 2/10 = 0.2分</li>
              </ul>
              <p className="mt-2 font-medium text-purple-700">故【组平均积分】 = 3 + 3.71 + 0.2 = 6.91分</p>
            </div>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50/50">
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">排名</TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('teamName')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>组名</span><SortIcon columnKey="teamName" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('leader')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>组长</span><SortIcon columnKey="leader" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('avgScore')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>平均积分</span><SortIcon columnKey="avgScore" />
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teamStats.map((team, idx) => (
              <TableRow key={team.teamName} className="hover:bg-blue-50/30">
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">{idx + 1}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap font-medium">
                  <button onClick={() => onSelectTeam(team.teamName)} className="text-blue-600 hover:underline">{team.teamName}</button>
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap font-medium">
                  <button onClick={() => onSelectPerson(team.leader)} className="text-blue-600 hover:underline">{team.leader}</button>
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-purple-600 font-semibold">{formatNum(team.avgScore.toFixed(2))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function TeamAccuracyRankView({ teams, onSelectTeam, onSelectPerson }) {
  const [sortConfig, setSortConfig] = useState({ key: 'avgAccuracy', direction: 'desc' });
  const [helpOpen, setHelpOpen] = useState(false);

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'desc' };
    });
  };

  const getTeamAccuracyStats = () => {
    const teamList = Object.values(teams).map(team => {
      return {
        teamName: team.teamName,
        leader: team.leader,
        totalItems: team.totalItems,
        totalCorrect: team.totalCorrect,
        avgAccuracy: team.avgAccuracy
      };
    });

    return teamList.sort((a, b) => {
      let aVal, bVal;
      switch (sortConfig.key) {
        case 'teamName': aVal = a.teamName; bVal = b.teamName; break;
        case 'leader': aVal = a.leader; bVal = b.leader; break;
        case 'totalItems': aVal = a.totalItems; bVal = b.totalItems; break;
        case 'totalCorrect': aVal = a.totalCorrect; bVal = b.totalCorrect; break;
        case 'avgAccuracy': aVal = a.avgAccuracy; bVal = b.avgAccuracy; break;
        default: return 0;
      }
      if (typeof aVal === 'string') {
        return sortConfig.direction === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });
  };

  const SortIcon = ({ columnKey }) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpDown size={12} className="text-gray-400" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUp size={12} className="text-blue-600" />
      : <ArrowDown size={12} className="text-blue-600" />;
  };

  const teamStats = getTeamAccuracyStats();

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center gap-2 mb-4">
        <Target size={18} className="text-emerald-600" />
        <h2 className="text-base font-bold text-gray-900">组项目平均准确率排行榜</h2>
        <span className="text-xs text-gray-400">({teamStats.length}个组)</span>
        <button onClick={() => setHelpOpen(!helpOpen)} className={`p-1 rounded transition-colors ${helpOpen ? 'bg-emerald-100 text-emerald-600' : 'hover:bg-gray-100 text-gray-400'}`} title="查看帮助">
          <HelpCircle size={16} />
        </button>
      </div>
      {helpOpen && (
        <div className="mb-4 p-4 bg-emerald-50/50 border border-emerald-100 rounded-lg relative animate-in fade-in slide-in-from-top-2 duration-200">
          <button onClick={() => setHelpOpen(false)} className="absolute top-3 right-3 text-gray-400 hover:text-gray-600">
            <X size={16} />
          </button>
          <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
            <HelpCircle size={16} className="text-emerald-600" />
            组项目平均准确率排行榜 - 计算说明
          </h3>
          <div className="space-y-4 text-sm text-gray-700">
            <p className="font-medium">组平均准确率的计算方式：</p>
            <div className="space-y-3 pl-4">
              <p>1. 统计该组所有成员在<strong>全检项目</strong>和<strong>抽检项目</strong>中的表现</p>
              <p>2. 汇总该组的<strong>总做题数</strong>（所有成员的总条目数之和）</p>
              <p>3. 汇总该组的<strong>总正确数</strong>（所有成员的正确条目数之和）</p>
              <p>4. 计算组平均准确率 = 总正确数 / 总做题数 × 100%</p>
            </div>
            <div className="bg-white p-4 rounded-lg border border-emerald-100">
              <p className="font-medium mb-2">举例：</p>
              <p className="mb-2">一队二组有10名成员：</p>
              <ul className="list-disc pl-6 space-y-1">
                <li>成员A：做了50题，对了45题</li>
                <li>成员B：做了60题，对了54题</li>
                <li>...（其他成员）</li>
                <li>全组总做题数：500题</li>
                <li>全组总正确数：450题</li>
              </ul>
              <p className="mt-2 font-medium text-emerald-700">故【组平均准确率】 = 450 / 500 × 100% = 90%</p>
            </div>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50/50">
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">排名</TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('teamName')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>组名</span><SortIcon columnKey="teamName" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('leader')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>组长</span><SortIcon columnKey="leader" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('totalItems')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>总做题数</span><SortIcon columnKey="totalItems" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('totalCorrect')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>正确数</span><SortIcon columnKey="totalCorrect" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('avgAccuracy')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>平均准确率</span><SortIcon columnKey="avgAccuracy" />
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teamStats.map((team, idx) => (
              <TableRow key={team.teamName} className="hover:bg-blue-50/30">
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">{idx + 1}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap font-medium">
                  <button onClick={() => onSelectTeam(team.teamName)} className="text-blue-600 hover:underline">{team.teamName}</button>
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap font-medium">
                  <button onClick={() => onSelectPerson(team.leader)} className="text-blue-600 hover:underline">{team.leader}</button>
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{team.totalItems}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{team.totalCorrect}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-emerald-600 font-semibold">{formatNum(team.avgAccuracy.toFixed(2))}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ProjectStatsView({ grouped }) {
  const [sortConfig, setSortConfig] = useState({ key: 'date', direction: 'desc' });
  const [helpOpen, setHelpOpen] = useState(false);

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'desc' };
    });
  };

  const extractProjectDate = (projectName) => {
    // 尝试匹配 MMDD 格式（如 0414GSB、0501质检）
    const mmddMatch = projectName.match(/^(\d{2})(\d{2})/);
    if (mmddMatch) {
      const month = parseInt(mmddMatch[1], 10);
      const day = parseInt(mmddMatch[2], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return month * 10000 + day * 100;
      }
    }
    
    // 尝试匹配 YYYY-MM-DD 格式（如 2024-05-01GSB）
    const yyyymmddMatch = projectName.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (yyyymmddMatch) {
      const year = parseInt(yyyymmddMatch[1], 10);
      const month = parseInt(yyyymmddMatch[2], 10);
      const day = parseInt(yyyymmddMatch[3], 10);
      return year * 10000 + month * 100 + day;
    }
    
    // 尝试匹配 YYYY-MM 格式（如 2024-05GSB）
    const yyyymmMatch = projectName.match(/^(\d{4})-(\d{2})/);
    if (yyyymmMatch) {
      const year = parseInt(yyyymmMatch[1], 10);
      const month = parseInt(yyyymmMatch[2], 10);
      return year * 10000 + month * 100;
    }
    
    // 尝试匹配 MM月 格式（如 05月GSB质检）
    const monthMatch = projectName.match(/^(\d{1,2})月/);
    if (monthMatch) {
      const month = parseInt(monthMatch[1], 10);
      if (month >= 1 && month <= 12) {
        return month * 10000;
      }
    }
    
    // 无法识别日期格式，返回0（排在最后）
    return 0;
  };

  const getProjectStats = () => {
    const projectMap = {};
    Object.values(grouped).forEach(person => {
      [...person.projects, ...person.spotChecks].forEach(record => {
        const projectName = record['名称'];
        if (!projectName) return;
        if (!projectMap[projectName]) {
          projectMap[projectName] = {
            name: projectName,
            link: record['链接'] || '',
            totalItems: 0,
            correctItems: 0,
            participants: new Set(),
          };
        }
        if (!projectMap[projectName].link && record['链接']) {
          projectMap[projectName].link = record['链接'];
        }
        const items = parseInt(record['总条目数'] || '0', 10) || 0;
        const correct = parseInt(record['正确条目数'] || '0', 10) || 0;
        projectMap[projectName].totalItems += items;
        projectMap[projectName].correctItems += correct;
        projectMap[projectName].participants.add(person.name);
      });
    });

    const projectStats = Object.values(projectMap).map(proj => {
      const dateVal = extractProjectDate(proj.name);
      return {
        name: proj.name,
        link: proj.link,
        totalItems: proj.totalItems,
        correctItems: proj.correctItems,
        accuracy: proj.totalItems > 0 ? (proj.correctItems / proj.totalItems * 100) : 0,
        participantCount: proj.participants.size,
        dateVal: dateVal
      };
    });

    return projectStats.sort((a, b) => {
      let aVal, bVal;
      switch (sortConfig.key) {
        case 'name': aVal = a.name; bVal = b.name; break;
        case 'date': 
          aVal = a.dateVal; 
          bVal = b.dateVal;
          // 日期相同时，按名称排序
          if (aVal === bVal) {
            return sortConfig.direction === 'asc' 
              ? a.name.localeCompare(b.name, 'zh-CN') 
              : b.name.localeCompare(a.name, 'zh-CN');
          }
          break;
        case 'totalItems': aVal = a.totalItems; bVal = b.totalItems; break;
        case 'correctItems': aVal = a.correctItems; bVal = b.correctItems; break;
        case 'accuracy': aVal = a.accuracy; bVal = b.accuracy; break;
        case 'participantCount': aVal = a.participantCount; bVal = b.participantCount; break;
        default: return 0;
      }
      if (typeof aVal === 'string') {
        return sortConfig.direction === 'asc' ? aVal.localeCompare(bVal, 'zh-CN') : bVal.localeCompare(aVal, 'zh-CN');
      }
      return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });
  };

  const SortIcon = ({ columnKey }) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpDown size={12} className="text-gray-400" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUp size={12} className="text-blue-600" />
      : <ArrowDown size={12} className="text-blue-600" />;
  };

  const projectStats = getProjectStats();

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center gap-2 mb-4">
        <FolderOpen size={18} className="text-purple-600" />
        <h2 className="text-base font-bold text-gray-900">项目统计</h2>
        <span className="text-xs text-gray-400">({projectStats.length}个项目)</span>
        <button onClick={() => setHelpOpen(!helpOpen)} className={`p-1 rounded transition-colors ${helpOpen ? 'bg-purple-100 text-purple-600' : 'hover:bg-gray-100 text-gray-400'}`} title="查看帮助">
          <HelpCircle size={16} />
        </button>
      </div>
      {helpOpen && (
        <div className="mb-4 p-4 bg-purple-50/50 border border-purple-100 rounded-lg relative animate-in fade-in slide-in-from-top-2 duration-200">
          <button onClick={() => setHelpOpen(false)} className="absolute top-3 right-3 text-gray-400 hover:text-gray-600">
            <X size={16} />
          </button>
          <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
            <HelpCircle size={16} className="text-purple-600" />
            项目统计 - 说明
          </h3>
          <div className="space-y-4 text-sm text-gray-700">
            <p className="font-medium">项目统计汇总了所有成员在各个项目上的表现：</p>
            <div className="space-y-3 pl-4">
              <div>
                <p className="font-medium text-blue-600">总条目数</p>
                <p className="text-gray-600">该项目中所有参与人员被检的条目总数</p>
              </div>
              <div>
                <p className="font-medium text-emerald-600">正确条目数</p>
                <p className="text-gray-600">该项目中所有参与人员答对的条目总数</p>
              </div>
              <div>
                <p className="font-medium text-purple-600">准确率</p>
                <p className="text-gray-600">正确条目数 / 总条目数 × 100%</p>
              </div>
              <div>
                <p className="font-medium text-amber-600">参与人数</p>
                <p className="text-gray-600">参与该项目的成员总数</p>
              </div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-purple-100">
              <p className="font-medium mb-2">排序规则：</p>
              <p className="text-gray-600">默认按项目名称前四位数字（日期）降序排列，最新的项目排在最前面。</p>
            </div>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-gray-50/50">
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('name')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>项目名</span><SortIcon columnKey="name" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('totalItems')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>总条目数</span><SortIcon columnKey="totalItems" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('correctItems')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>正确条目数</span><SortIcon columnKey="correctItems" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('accuracy')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>准确率</span><SortIcon columnKey="accuracy" />
                </button>
              </TableHead>
              <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                <button onClick={() => handleSort('participantCount')} className="flex items-center gap-1 hover:text-blue-600 transition-colors">
                  <span>参与人数</span><SortIcon columnKey="participantCount" />
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projectStats.map((proj, idx) => (
              <TableRow key={idx} className="hover:bg-blue-50/30">
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">
                  {proj.link ? (
                    <a href={proj.link} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{proj.name}</a>
                  ) : proj.name}
                </TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{proj.totalItems}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{proj.correctItems}</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-emerald-600 font-semibold">{proj.accuracy.toFixed(2)}%</TableCell>
                <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-blue-600 font-medium">{proj.participantCount}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function AccuracyStatsView({ grouped, onSelectPerson }) {
  const [sortConfig, setSortConfig] = useState({ key: 'accuracy', direction: 'desc' });
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterSquad, setFilterSquad] = useState('all');

  const handleSort = (key) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'desc' };
    });
  };

  const getSortedPersons = () => {
    const persons = Object.values(grouped);
    
    const filtered = persons.filter(person => {
      if (filterSquad !== 'all' && person.squadName !== filterSquad) return false;
      if (filterTeam !== 'all' && person.groupName !== filterTeam) return false;
      if (searchTerm) {
        const searchLower = searchTerm.toLowerCase();
        const nameMatch = person.name.toLowerCase().includes(searchLower);
        const emailMatch = person.email && person.email.toLowerCase().includes(searchLower);
        return nameMatch || emailMatch;
      }
      return true;
    });
    
    return filtered.sort((a, b) => {
      const accA = parseFloat((a.overallAccuracy?.['准确率'] || '0').replace('%', ''));
      const accB = parseFloat((b.overallAccuracy?.['准确率'] || '0').replace('%', ''));
      const itemsA = parseInt(a.overallAccuracy?.['总条目数'] || '0', 10);
      const itemsB = parseInt(b.overallAccuracy?.['总条目数'] || '0', 10);
      const correctA = parseInt(a.overallAccuracy?.['正确条目数'] || '0', 10);
      const correctB = parseInt(b.overallAccuracy?.['正确条目数'] || '0', 10);
      const projectCountA = (a.projects?.length || 0) + (a.spotChecks?.length || 0);
      const projectCountB = (b.projects?.length || 0) + (b.spotChecks?.length || 0);

      if (sortConfig.key === 'accuracy') {
        if (accA !== accB) return sortConfig.direction === 'asc' ? accA - accB : accB - accA;
        return sortConfig.direction === 'asc' ? itemsA - itemsB : itemsB - itemsA;
      } else if (sortConfig.key === 'totalItems') {
        if (itemsA !== itemsB) return sortConfig.direction === 'asc' ? itemsA - itemsB : itemsB - itemsA;
        return sortConfig.direction === 'asc' ? accA - accB : accB - accA;
      } else if (sortConfig.key === 'correctItems') {
        if (correctA !== correctB) return sortConfig.direction === 'asc' ? correctA - correctB : correctB - correctA;
        return sortConfig.direction === 'asc' ? accA - accB : accB - accA;
      } else if (sortConfig.key === 'projectCount') {
        if (projectCountA !== projectCountB) return sortConfig.direction === 'asc' ? projectCountA - projectCountB : projectCountB - projectCountA;
        return sortConfig.direction === 'asc' ? accA - accB : accB - accA;
      } else if (sortConfig.key === 'name') {
        return sortConfig.direction === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
      } else if (sortConfig.key === 'groupName') {
        return sortConfig.direction === 'asc' ? a.groupName.localeCompare(b.groupName) : b.groupName.localeCompare(a.groupName);
      } else if (sortConfig.key === 'squadName') {
        return sortConfig.direction === 'asc' ? a.squadName.localeCompare(b.squadName) : b.squadName.localeCompare(a.squadName);
      }
      return 0;
    });
  };

  const SortIcon = ({ columnKey, config }) => {
    if (config.key !== columnKey) {
      return <ArrowUpDown size={12} className="text-gray-400" />;
    }
    return config.direction === 'asc' 
      ? <ArrowUp size={12} className="text-blue-600" />
      : <ArrowDown size={12} className="text-blue-600" />;
  };

  const sortedPersons = getSortedPersons();
  const allTeams = [...new Set(Object.values(grouped).map(p => p.groupName))].sort();
  const allSquads = [...new Set(Object.values(grouped).map(p => p.squadName).filter(s => s !== '-'))].sort((a, b) => extractTeamNumber(a) - extractTeamNumber(b));

  const displayTeams = filterSquad === 'all' ? allTeams : allTeams.filter(t => getSquadName(t) === filterSquad);

  const handleSquadChange = (val) => {
    setFilterSquad(val);
    if (val !== 'all' && filterTeam !== 'all' && getSquadName(filterTeam) !== val) {
      setFilterTeam('all');
    }
  };

  const handleTeamChange = (val) => {
    setFilterTeam(val);
    if (val !== 'all') {
      setFilterSquad(getSquadName(val));
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-gray-200 p-4">
        <div className="flex items-center gap-2 mb-4">
          <Target size={18} className="text-blue-600" />
          <h2 className="text-base font-bold text-gray-900">个人项目准确率排行榜</h2>
          <span className="text-xs text-gray-400">({sortedPersons.length}人)</span>
          <button onClick={() => setHelpOpen(!helpOpen)} className={`p-1 rounded transition-colors ${helpOpen ? 'bg-blue-100 text-blue-600' : 'hover:bg-gray-100 text-gray-400'}`} title="查看帮助">
            <HelpCircle size={16} />
          </button>
        </div>
        {helpOpen && (
          <div className="mb-4 p-4 bg-blue-50/50 border border-blue-100 rounded-lg relative animate-in fade-in slide-in-from-top-2 duration-200">
            <button onClick={() => setHelpOpen(false)} className="absolute top-3 right-3 text-gray-400 hover:text-gray-600">
              <X size={16} />
            </button>
            <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
              <HelpCircle size={16} className="text-blue-600" />
              准确率排行榜 - 计算说明
            </h3>
            <div className="space-y-4 text-sm text-gray-700">
              <p className="font-medium">准确率以所有项目计算，具体计算公式：</p>
              <div className="space-y-2 pl-4">
                <p><strong>【项目准确率】</strong>的计算方式是【该项目中被检的准确的条数】除以【该项目中被检的总条数】。</p>
                <p><strong>【个人准确率】</strong>的计算方式是【所有项目总正确条目数】除以【所有项目总条目数】。</p>
              </div>
              <div className="bg-white p-4 rounded-lg border border-blue-100">
                <p className="font-medium mb-2">举例：</p>
                <p className="mb-2">小A参与了3个项目：</p>
                <ul className="list-disc pl-6 space-y-1">
                  <li>项目1做了10题对了9题，准确率 = 9/10 = 90%</li>
                  <li>项目2做了20题对了16题，准确率 = 16/20 = 80%</li>
                  <li>项目3是抽检项目，抽了15题对了12题，准确率 = 12/15 = 80%</li>
                </ul>
                <p className="mt-2 font-medium text-blue-700">故【个人准确率】 = (9 + 16 + 12) / (10 + 20 + 15) = 37/45 ≈ 82.22%</p>
              </div>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3 mb-4">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <Input
              placeholder="搜索姓名或邮箱..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-9 h-9 text-sm"
            />
            {searchTerm && (
              <button
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                onClick={() => setSearchTerm('')}
              >
                <X size={14} />
              </button>
          )}
        </div>
        <Select value={filterSquad} onValueChange={handleSquadChange}>
          <SelectTrigger className="w-32 h-9 text-sm">
            <SelectValue placeholder="筛选队名" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-sm">全部队伍</SelectItem>
            {allSquads.map(squad => (
              <SelectItem key={squad} value={squad} className="text-sm">
                {squad}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterTeam} onValueChange={handleTeamChange}>
          <SelectTrigger className="w-48 h-9 text-sm">
            <SelectValue placeholder="筛选小组" />
          </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-sm">全部小组</SelectItem>
              {displayTeams.map(teamName => (
                <SelectItem key={teamName} value={teamName} className="text-sm">
                  {teamName}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        {(searchTerm || filterTeam !== 'all' || filterSquad !== 'all') && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchTerm('');
              setFilterTeam('all');
              setFilterSquad('all');
            }}
            className="gap-1.5 text-xs h-9"
            >
              <X size={14} />
              清空筛选
            </Button>
          )}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50/50">
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <span>排名</span>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('name')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>姓名</span>
                    <SortIcon columnKey="name" config={sortConfig} />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('squadName')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>队名</span>
                    <SortIcon columnKey="squadName" config={sortConfig} />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('groupName')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>组名</span>
                    <SortIcon columnKey="groupName" config={sortConfig} />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('projectCount')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>项目数</span>
                    <SortIcon columnKey="projectCount" config={sortConfig} />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('totalItems')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>总条目数</span>
                    <SortIcon columnKey="totalItems" config={sortConfig} />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('correctItems')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>正确条目数</span>
                    <SortIcon columnKey="correctItems" config={sortConfig} />
                  </button>
                </TableHead>
                <TableHead className="text-xs font-medium text-gray-600 whitespace-nowrap px-3 py-2">
                  <button
                    onClick={() => handleSort('accuracy')}
                    className="flex items-center gap-1 hover:text-blue-600 transition-colors"
                  >
                    <span>准确率</span>
                    <SortIcon columnKey="accuracy" config={sortConfig} />
                  </button>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedPersons.map((person, idx) => {
                const items = formatNum(person.overallAccuracy?.['总条目数']);
                const correct = formatNum(person.overallAccuracy?.['正确条目数']);
                const accuracy = formatPercent(person.overallAccuracy?.['准确率']);
                const projectCount = (person.projects?.length || 0) + (person.spotChecks?.length || 0);
                return (
                  <React.Fragment key={person.name}>
                    <TableRow className="hover:bg-blue-50/30">
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700 font-medium">
                        {person.projectRank}
                      </TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap font-medium">
                        <button
                          onClick={() => onSelectPerson(person.name)}
                          className="text-blue-600 hover:underline flex items-center gap-1"
                        >
                          {person.name}
                          {person.isLeader && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 text-xs rounded">组长</span>}
                        </button>
                      </TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{person.squadName}</TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{person.groupName}</TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{projectCount}</TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{items}</TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-gray-700">{correct}</TableCell>
                      <TableCell className="text-xs px-3 py-2 whitespace-nowrap text-emerald-600 font-semibold">{accuracy}</TableCell>
                    </TableRow>
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [baseGrouped, setBaseGrouped] = useState({});
  const [grouped, setGrouped] = useState({});
  const [teams, setTeams] = useState({});
  const [isEdit, setIsEdit] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [addMonthDialogOpen, setAddMonthDialogOpen] = useState(false);
  const [newMonthValue, setNewMonthValue] = useState('');
  const [months, setMonths] = useState([]);
  const [currentMonth, setCurrentMonth] = useState('');
  const [uploadMonth, setUploadMonth] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterSquad, setFilterSquad] = useState('all');
  const [globalRoleFilter, setGlobalRoleFilter] = useState('all');
  const [expandedTeams, setExpandedTeams] = useState({});
  const [avatars, setAvatars] = useState({});
  const [infoflowLinks, setInfoflowLinks] = useState({});
  const [isClosing, setIsClosing] = useState(false);
  const [currentView, setCurrentView] = useState('person');
  
  // 点赞系统状态
  const [currentUserEmail, setCurrentUserEmail] = useState('');
  const [adminEmails, setAdminEmails] = useState([]);
  const [likesData, setLikesData] = useState({});
  const [adminConfigOpen, setAdminConfigOpen] = useState(false);
  const [adminEmailsInput, setAdminEmailsInput] = useState('');

  const scrollPosRef = useRef(0);
  const isModalOpenRef = useRef(false);
  const TOTAL_VIEW = '__TOTAL__';

  useEffect(() => {
    const isNowOpen = !!(selectedPerson || selectedTeam);
    
    if (isNowOpen && !isModalOpenRef.current) {
      scrollPosRef.current = window.pageYOffset || document.documentElement.scrollTop;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollPosRef.current}px`;
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }
      isModalOpenRef.current = true;
    } else if (!isNowOpen && isModalOpenRef.current) {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      document.body.style.paddingRight = '';
      
      window.scrollTo(0, scrollPosRef.current);
      isModalOpenRef.current = false;
    }
  }, [selectedPerson, selectedTeam]);

  useEffect(() => {
    return () => {
      if (isModalOpenRef.current) {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        document.body.style.paddingRight = '';
      }
    };
  }, []);

  const loadMonths = useCallback(async () => {
    try {
      const storedMonths = await Ku.dataStorage.getItem(MONTHS_KEY) || [];
      setMonths(storedMonths);
      if (storedMonths.length > 0 && !currentMonth) {
        setCurrentMonth(storedMonths[storedMonths.length - 1]);
      }
    } catch (e) {
      console.error('加载月份列表失败', e);
    }
  }, [currentMonth]);

  const loadData = useCallback(async (month) => {
    if (!month) {
      setBaseGrouped({});
      return;
    }
    
    if (month === TOTAL_VIEW) {
      try {
        const latestMonth = months.length > 0 ? months[months.length - 1] : null;
        
        let activePersonNames = new Set();
        if (latestMonth) {
          const latestKey = getMonthKey(latestMonth);
          const latestRecords = await Ku.dataStorage.getItem(latestKey) || [];
          latestRecords.forEach(r => {
            const name = r['姓名'];
            if (name) activePersonNames.add(name);
          });
        }
        
        const allRecords = [];
        for (const m of months) {
          const key = getMonthKey(m);
          const records = await Ku.dataStorage.getItem(key) || [];
          const recordsWithMonth = records.map(r => ({ ...r, '月份': m }));
          allRecords.push(...recordsWithMonth);
        }
        
        const filteredRecords = allRecords.filter(r => activePersonNames.has(r['姓名']));
        
        let g = groupByName(filteredRecords, true, latestMonth);
        g = calculateAllRanks(g);
        setBaseGrouped(g);
      } catch (e) {
        console.error('加载总计数据失败', e);
        setBaseGrouped({});
      }
      return;
    }
    
    try {
      const key = getMonthKey(month);
      const records = await Ku.dataStorage.getItem(key) || [];
      let g = groupByName(records, false, null);
      g = calculateAllRanks(g);
      setBaseGrouped(g);
    } catch (e) {
      console.error('加载数据失败', e);
      setBaseGrouped({});
    }
  }, [months]);

  useEffect(() => {
    if (!baseGrouped || Object.keys(baseGrouped).length === 0) {
      setGrouped({});
      setTeams({});
      return;
    }

    const filteredGrouped = {};
    Object.values(baseGrouped).forEach(p => {
      if (globalRoleFilter === 'leader' && !p.isLeader) return;
      if (globalRoleFilter === 'member' && p.isLeader) return;

      const personClone = { ...p };
      if (globalRoleFilter === 'all') {
        personClone.projectRank = p.overallProjectRank;
        personClone.scoreRank = p.overallScoreRank;
        personClone.rankLabel = '总排名';
      } else if (globalRoleFilter === 'leader') {
        personClone.projectRank = p.leaderProjectRank;
        personClone.scoreRank = p.leaderScoreRank;
        personClone.rankLabel = '组长排名';
      } else {
        personClone.projectRank = p.memberProjectRank;
        personClone.scoreRank = p.memberScoreRank;
        personClone.rankLabel = '组员排名';
      }
      filteredGrouped[p.name] = personClone;
    });

    let t = groupByTeam(filteredGrouped);
    t = calculateTeamRanks(t);
    setGrouped(filteredGrouped);
    setTeams(t);
  }, [baseGrouped, globalRoleFilter]);

  const loadAvatars = useCallback(async () => {
    try {
      const allData = await Ku.dataStorage.getItems('wuhan_team_avatar_');
      const avatarMap = {};
      Object.entries(allData).forEach(([key, value]) => {
        const email = key.replace('wuhan_team_avatar_', '');
        avatarMap[email] = value;
      });
      setAvatars(avatarMap);
    } catch (e) {
      console.error('加载头像失败', e);
    }
  }, []);

  const loadInfoflowLinks = useCallback(async () => {
    try {
      const linkMap = await Ku.dataStorage.getItem('wuhan_team_infoflow_all_links') || {};
      setInfoflowLinks(linkMap);
    } catch (e) {
      console.error('加载如流链接失败', e);
    }
  }, []);

  const saveCurrentUserAvatar = useCallback(async () => {
    try {
      const userInfo = await Ku.getUserInfo();
      const email = userInfo.email.toLowerCase();
      const avatar = userInfo.avatar;
      
      if (email && avatar) {
        const avatarKey = `wuhan_team_avatar_${email}`;
        await Ku.dataStorage.setItem(avatarKey, avatar);
        setAvatars(prev => ({
          ...prev,
          [email]: avatar
        }));
      }
    } catch (e) {
      console.error('保存用户头像失败', e);
    }
  }, []);

  const loadLikesData = useCallback(async () => {
    try {
      const allLikes = await Ku.dataStorage.getItems(LIKE_PREFIX);
      const today = new Date().toISOString().split('T')[0];
      const newLikesData = {};

      Object.keys(allLikes).forEach(key => {
        if (!key.startsWith(LIKE_PREFIX)) return;
        const rest = key.slice(LIKE_PREFIX.length);
        const parts = rest.split('_');
        if (parts.length < 3) return;
        
        const date = parts.pop();
        const adminEmail = parts.pop();
        const encodedName = parts.join('_');
        const personName = decodeURIComponent(encodedName);

        if (!newLikesData[personName]) {
          newLikesData[personName] = { total: 0, likedTodayByMe: false, todayKey: null };
        }
        newLikesData[personName].total += 1;

        if (currentUserEmail && adminEmail === currentUserEmail && date === today) {
          newLikesData[personName].likedTodayByMe = true;
          newLikesData[personName].todayKey = key;
        }
      });
      
      
      setLikesData(newLikesData);
    } catch (e) {
      console.error('加载点赞数据失败', e);
    }
  }, [currentUserEmail, grouped]);

  useEffect(() => {
    Ku.getDocInfo().then(info => {
      setIsEdit(info.status === 'edit');
    }).catch(() => {});
    
    Ku.getUserInfo().then(info => {
      if (info && info.email) {
        setCurrentUserEmail(info.email.toLowerCase());
      }
    }).catch(() => {});

    Ku.dataStorage.getItem(ADMINS_KEY).then(admins => {
      if (admins && Array.isArray(admins)) {
        setAdminEmails(admins);
      }
    }).catch(() => {});

    loadMonths();
    loadAvatars();
    loadInfoflowLinks();
    saveCurrentUserAvatar();
  }, [loadMonths, loadAvatars, loadInfoflowLinks, saveCurrentUserAvatar]);

  useEffect(() => {
    if (currentMonth) {
      loadData(currentMonth);
    }
  }, [currentMonth, loadData]);

  useEffect(() => {
    loadLikesData();
  }, [loadLikesData]);

  const isAdmin = currentUserEmail && adminEmails.includes(currentUserEmail);

  const handleToggleLike = async (personName, e) => {
    if (e) e.stopPropagation();
    if (!isAdmin) {
      toast.error('只有管理员可以点赞');
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const encodedName = encodeURIComponent(personName);
    const key = `${LIKE_PREFIX}${encodedName}_${currentUserEmail}_${today}`;
    const personLikes = likesData[personName] || { total: 0, likedTodayByMe: false, todayKey: null };

    try {
      if (personLikes.likedTodayByMe) {
        await Ku.dataStorage.removeItem(key);
        setLikesData(prev => ({
          ...prev,
          [personName]: {
            ...personLikes,
            total: Math.max(0, personLikes.total - 1),
            likedTodayByMe: false,
            todayKey: null
          }
        }));
        toast.success(`已撤回对 ${personName} 的点赞`);
      } else {
        await Ku.dataStorage.setItem(key, 1);
        setLikesData(prev => ({
          ...prev,
          [personName]: {
            ...personLikes,
            total: personLikes.total + 1,
            likedTodayByMe: true,
            todayKey: key
          }
        }));
        toast.success(`已给 ${personName} 点赞`);
      }
    } catch (err) {
      toast.error('操作失败: ' + err.message);
    }
  };

  const handleSaveAdmins = async () => {
    const emails = adminEmailsInput.split('\n')
      .map(e => e.trim().toLowerCase())
      .filter(e => e);
    try {
      await Ku.dataStorage.setItem(ADMINS_KEY, emails);
      setAdminEmails(emails);
      setAdminConfigOpen(false);
      toast.success('管理员配置已保存');
    } catch (e) {
      toast.error('保存失败: ' + e.message);
    }
  };

  const handleAddMonth = useCallback(async () => {
    const trimmed = newMonthValue.trim();
    if (!trimmed) {
      toast.error('请输入月份');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(trimmed)) {
      toast.error('月份格式错误,请使用 YYYY-MM 格式(如 2024-04)');
      return;
    }
    if (months.includes(trimmed)) {
      toast.error('该月份已存在');
      return;
    }
    try {
      const newMonths = [...months, trimmed].sort();
      await Ku.dataStorage.setItem(MONTHS_KEY, newMonths);
      setMonths(newMonths);
      setCurrentMonth(trimmed);
      setNewMonthValue('');
      setAddMonthDialogOpen(false);
      toast.success(`已添加月份: ${trimmed}`);
    } catch (err) {
      toast.error('添加月份失败: ' + err.message);
    }
  }, [newMonthValue, months]);

  const handleUploadCSV = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!uploadMonth) {
      toast.error('请先选择要上传到的月份');
      return;
    }
    setLoading(true);
    try {
      let newRecords = [];
      if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        const data = await file.arrayBuffer();
        const wb = XLSX.read(data, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        newRecords = XLSX.utils.sheet_to_json(ws, { defval: '' });
      } else {
        const text = await file.text();
        newRecords = parseCSV(text);
      }

      const validRecords = newRecords.filter(r => r['姓名']);
      if (validRecords.length === 0) {
        toast.error('未解析到有效数据,请检查文件格式');
        setLoading(false);
        return;
      }

      const key = getMonthKey(uploadMonth);
      await Ku.dataStorage.setItem(key, validRecords);

      toast.success(`成功导入 ${validRecords.length} 条记录到 ${uploadMonth}`);
      if (currentMonth === uploadMonth) {
        await loadData(currentMonth);
      }
    } catch (err) {
      toast.error('文件解析失败: ' + err.message);
    }
    setLoading(false);
    e.target.value = '';
  }, [uploadMonth, currentMonth, loadData]);

  const handleUploadInfoflow = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      let records = [];
      if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        const data = await file.arrayBuffer();
        const wb = XLSX.read(data, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        records = XLSX.utils.sheet_to_json(ws, { defval: '' });
      } else {
        const text = await file.text();
        records = parseCSV(text);
      }

      let successCount = 0;
      const existingLinks = await Ku.dataStorage.getItem('wuhan_team_infoflow_all_links') || {};
      const newLinks = { ...existingLinks };
      
      for (const record of records) {
        const name = (record['姓名'] || '').trim();
        const link = (record['如流链接'] || '').trim();
        
        if (name && link) {
          newLinks[name] = link;
          successCount++;
        }
      }

      if (successCount > 0) {
        await Ku.dataStorage.setItem('wuhan_team_infoflow_all_links', newLinks);
        await loadInfoflowLinks();
        toast.success(`成功导入 ${successCount} 条如流链接`);
      } else {
        toast.error('未找到有效的如流链接数据');
      }
    } catch (err) {
      toast.error('文件解析失败: ' + err.message);
    }
    setLoading(false);
    e.target.value = '';
  }, [loadInfoflowLinks]);

  const handleDeleteMonth = useCallback(async () => {
    if (!currentMonth) return;
    try {
      const key = getMonthKey(currentMonth);
      await Ku.dataStorage.removeItem(key);
      
      const newMonths = months.filter(m => m !== currentMonth);
      await Ku.dataStorage.setItem(MONTHS_KEY, newMonths);
      
      setMonths(newMonths);
      setBaseGrouped({});
      setSelectedPerson(null);
      setSelectedTeam(null);
      setSearchTerm('');
      
      if (newMonths.length > 0) {
        setCurrentMonth(newMonths[newMonths.length - 1]);
      } else {
        setCurrentMonth('');
      }
      
      toast.success(`已删除月份 ${currentMonth} 的所有数据`);
      setDeleteDialogOpen(false);
    } catch (err) {
      toast.error('删除失败: ' + err.message);
    }
  }, [currentMonth, months]);

  const handleClose = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => {
      setSelectedPerson(null);
      setSelectedTeam(null);
      setIsClosing(false);
    }, 300);
  }, []);

  const handleSelectPerson = useCallback((name) => {
    setSelectedPerson(name);
    setSelectedTeam(null);
    setIsClosing(false);
  }, []);

  const handleSelectTeam = useCallback((teamName) => {
    setSelectedTeam(teamName);
    setSelectedPerson(null);
    setIsClosing(false);
  }, []);

  const getTeamMembers = useCallback((teamName) => {
    return Object.values(grouped)
      .filter(person => person.groupName === teamName)
      .filter(person => {
        if (!searchTerm) return true;
        const searchLower = searchTerm.toLowerCase();
        const nameMatch = person.name.toLowerCase().includes(searchLower);
        const emailMatch = person.email && person.email.toLowerCase().includes(searchLower);
        return nameMatch || emailMatch;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }, [grouped, searchTerm]);

  const filteredTeams = Object.values(teams)
    .sort((a, b) => {
      const numA = extractTeamNumber(a.teamName);
      const numB = extractTeamNumber(b.teamName);
      if (numA !== numB) return numA - numB;
      return a.teamName.localeCompare(b.teamName);
    })
    .filter(team => {
      if (filterSquad !== 'all' && team.squadName !== filterSquad) return false;
      if (filterTeam !== 'all' && team.teamName !== filterTeam) return false;
      if (searchTerm) {
        const members = getTeamMembers(team.teamName);
        return members.length > 0;
      }
      return true;
    });

  const teamNames = Object.keys(teams).sort((a, b) => {
    const numA = extractTeamNumber(a);
    const numB = extractTeamNumber(b);
    if (numA !== numB) return numA - numB;
    return a.localeCompare(b);
  });

  const allSquads = [...new Set(Object.values(teams).map(t => t.squadName).filter(s => s !== '-'))].sort((a, b) => extractTeamNumber(a) - extractTeamNumber(b));

  const displayTeams = filterSquad === 'all' ? teamNames : teamNames.filter(t => getSquadName(t) === filterSquad);

  const handleSquadChange = (val) => {
    setFilterSquad(val);
    if (val !== 'all' && filterTeam !== 'all' && getSquadName(filterTeam) !== val) {
      setFilterTeam('all');
    }
  };

  const handleTeamChange = (val) => {
    setFilterTeam(val);
    if (val !== 'all') {
      setFilterSquad(getSquadName(val));
    }
  };

  const toggleTeam = (teamName) => {
    setExpandedTeams(prev => ({
      ...prev,
      [teamName]: !prev[teamName]
    }));
  };

  useEffect(() => {
    const initialExpanded = {};
    Object.keys(teams).forEach(teamName => {
      initialExpanded[teamName] = true;
    });
    setExpandedTeams(initialExpanded);
  }, [teams]);

  return (
    <div className="min-h-screen bg-gray-50/80 p-4 sm:p-6 relative">
      <Toaster position="top-center" />
      <div className="max-w-7xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">武汉团队统计</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {currentView === 'person' ? '点击气泡查看详细信息' : 
               currentView === 'accuracy' ? '查看准确率排名' : 
               currentView === 'score' ? '查看积分排名详情' : 
               currentView === 'project' ? '查看所有项目的整体统计数据' :
               currentView === 'teamScore' ? '查看各组项目平均积分排名' :
               currentView === 'teamAccuracy' ? '查看各组项目平均准确率排名' : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isEdit && (
              <Dialog open={adminConfigOpen} onOpenChange={(open) => {
                setAdminConfigOpen(open);
                if (open) setAdminEmailsInput(adminEmails.join('\n'));
              }}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5 text-xs border-pink-200 text-pink-600 hover:bg-pink-50 hover:text-pink-700 mr-2">
                    <Settings size={14} />
                    点赞管理员配置
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>点赞管理员配置</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3">
                    <div>
                      <label className="text-sm text-gray-600 mb-2 block">请输入管理员邮箱（每行一个）</label>
                      <textarea
                        className="w-full h-40 p-3 border border-gray-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="admin1@baidu.com&#10;admin2@baidu.com"
                        value={adminEmailsInput}
                        onChange={(e) => setAdminEmailsInput(e.target.value)}
                      />
                      <p className="text-xs text-gray-400 mt-2">配置后，这些邮箱对应的用户将拥有点赞权限。</p>
                    </div>
                  </div>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline" size="sm">取消</Button>
                    </DialogClose>
                    <Button size="sm" onClick={handleSaveAdmins}>保存配置</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
            <div className="flex items-center gap-1 bg-white rounded-lg border border-gray-200 p-1">
              <button
                onClick={() => setCurrentView('person')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  currentView === 'person'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                个人信息
              </button>
              <button
                onClick={() => setCurrentView('accuracy')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  currentView === 'accuracy'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                准确率排行榜
              </button>
              <button
                onClick={() => setCurrentView('score')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  currentView === 'score'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                积分排行榜
              </button>
              <button
                onClick={() => setCurrentView('project')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  currentView === 'project'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                项目统计
              </button>
              <button
                onClick={() => setCurrentView('teamScore')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  currentView === 'teamScore'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                组项目平均积分排行榜
              </button>
              <button
                onClick={() => setCurrentView('teamAccuracy')}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  currentView === 'teamAccuracy'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                组项目平均准确率排行榜
              </button>
            </div>
            {isEdit && (
              <>
                <Dialog open={addMonthDialogOpen} onOpenChange={setAddMonthDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                      <Plus size={14} />
                      添加月份
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>添加新月份</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3">
                      <div>
                        <label className="text-sm text-gray-600 mb-1 block">月份(格式:YYYY-MM)</label>
                        <Input
                          placeholder="例如:2024-04"
                          value={newMonthValue}
                          onChange={(e) => setNewMonthValue(e.target.value)}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <DialogClose asChild>
                        <Button variant="outline" size="sm">取消</Button>
                      </DialogClose>
                      <Button size="sm" onClick={handleAddMonth}>确认添加</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </>
            )}
          </div>
        </div>

        {months.length > 0 && (
          <div className="flex items-center justify-between gap-3 p-3 bg-white rounded-lg border border-gray-200 flex-wrap">
            <div className="flex items-center gap-3 flex-1 min-w-[300px]">
              <Calendar size={16} className="text-gray-400" />
              <div className="flex items-center gap-2 flex-wrap">
                {months.map(month => (
                  <button
                    key={month}
                    onClick={() => setCurrentMonth(month)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      currentMonth === month
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {month}
                  </button>
                ))}
                <button
                  onClick={() => setCurrentMonth(TOTAL_VIEW)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    currentMonth === TOTAL_VIEW
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'bg-purple-100 text-purple-700 hover:bg-purple-200'
                  }`}
                >
                  总计
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-1 bg-gray-100/80 p-1 rounded-lg border border-gray-200">
                <button
                  onClick={() => setGlobalRoleFilter('all')}
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all ${
                    globalRoleFilter === 'all'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
                  }`}
                >
                  全部
                </button>
                <button
                  onClick={() => setGlobalRoleFilter('leader')}
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all ${
                    globalRoleFilter === 'leader'
                      ? 'bg-white text-amber-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
                  }`}
                >
                  组长
                </button>
                <button
                  onClick={() => setGlobalRoleFilter('member')}
                  className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all ${
                    globalRoleFilter === 'member'
                      ? 'bg-white text-emerald-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
                  }`}
                >
                  组员
                </button>
              </div>

              {isEdit && currentMonth && currentMonth !== TOTAL_VIEW && (
                <div className="flex items-center gap-2 border-l border-gray-200 pl-3">
                  <Select value={uploadMonth} onValueChange={setUploadMonth}>
                    <SelectTrigger className="w-32 h-8 text-xs">
                      <SelectValue placeholder="选择月份" />
                    </SelectTrigger>
                    <SelectContent>
                      {months.map(month => (
                        <SelectItem key={month} value={month} className="text-xs">
                          {month}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    disabled={loading || !uploadMonth} 
                    className="gap-1.5 text-xs h-8" 
                    onClick={() => document.getElementById('csv-upload-input')?.click()}
                  >
                    <Upload size={14} />
                    {loading ? '导入中...' : '上传数据'}
                  </Button>
                  <input
                    id="csv-upload-input"
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="hidden"
                    onChange={handleUploadCSV}
                    disabled={loading}
                  />
                  <Button 
                    variant="outline" 
                    size="sm" 
                    disabled={loading} 
                    className="gap-1.5 text-xs h-8 border-emerald-200 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50" 
                    onClick={() => document.getElementById('infoflow-upload-input')?.click()}
                  >
                    <Upload size={14} />
                    {loading ? '导入中...' : '上传如流链接'}
                  </Button>
                  <input
                    id="infoflow-upload-input"
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="hidden"
                    onChange={handleUploadInfoflow}
                    disabled={loading}
                  />
                  <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm" className="gap-1.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200 h-8">
                        <Trash2 size={14} />
                        删除月份
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>确认删除</DialogTitle>
                      </DialogHeader>
                      <p className="text-sm text-gray-600">确定要删除月份 <span className="font-semibold">{currentMonth}</span> 的所有数据吗?此操作不可撤销。</p>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline" size="sm">取消</Button>
                        </DialogClose>
                        <Button variant="destructive" size="sm" onClick={handleDeleteMonth}>确认删除</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              )}
            </div>
          </div>
        )}

        {currentView === 'accuracy' && currentMonth && Object.keys(grouped).length > 0 && (
          <AccuracyStatsView
            grouped={grouped}
            onSelectPerson={handleSelectPerson}
          />
        )}

        {currentView === 'score' && currentMonth && Object.keys(grouped).length > 0 && (
          <ScoreStatsView
            grouped={grouped}
            onSelectPerson={handleSelectPerson}
          />
        )}

        {currentView === 'project' && currentMonth && Object.keys(grouped).length > 0 && (
          <ProjectStatsView
            grouped={grouped}
          />
        )}

        {currentView === 'teamScore' && currentMonth && Object.keys(teams).length > 0 && (
          <TeamScoreRankView
            teams={teams}
            onSelectTeam={handleSelectTeam}
            onSelectPerson={handleSelectPerson}
          />
        )}

        {currentView === 'teamAccuracy' && currentMonth && Object.keys(teams).length > 0 && (
          <TeamAccuracyRankView
            teams={teams}
            onSelectTeam={handleSelectTeam}
            onSelectPerson={handleSelectPerson}
          />
        )}

        {currentView === 'person' && currentMonth && Object.keys(grouped).length > 0 && (
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <div className="flex items-center gap-3 mb-4">
              <Filter size={16} className="text-gray-400" />
              <div className="flex-1 flex items-center gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <Input
                    placeholder="搜索姓名或邮箱..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9 pr-9 h-9 text-sm"
                  />
                  {searchTerm && (
                    <button
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      onClick={() => setSearchTerm('')}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <Select value={filterSquad} onValueChange={handleSquadChange}>
                  <SelectTrigger className="w-32 h-9 text-sm">
                    <SelectValue placeholder="筛选队名" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-sm">全部队伍</SelectItem>
                    {allSquads.map(squad => (
                      <SelectItem key={squad} value={squad} className="text-sm">
                        {squad}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={filterTeam} onValueChange={handleTeamChange}>
                  <SelectTrigger className="w-48 h-9 text-sm">
                    <SelectValue placeholder="筛选小组" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-sm">全部小组</SelectItem>
                    {displayTeams.map(teamName => (
                      <SelectItem key={teamName} value={teamName} className="text-sm">
                        {teamName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {(searchTerm || filterTeam !== 'all' || filterSquad !== 'all') && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchTerm('');
                      setFilterTeam('all');
                      setFilterSquad('all');
                    }}
                    className="gap-1.5 text-xs h-9"
                  >
                    <X size={14} />
                    清空筛选
                  </Button>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {filteredTeams.length > 0 ? (
                filteredTeams.map(team => {
                  const members = getTeamMembers(team.teamName);
                  const isExpanded = expandedTeams[team.teamName];
                  
                  return (
                    <div key={team.teamName} className="space-y-3">
                      <TeamBubble
                        team={team}
                        isSelected={selectedTeam === team.teamName}
                        isExpanded={isExpanded}
                        onToggle={() => toggleTeam(team.teamName)}
                        onClick={() => handleSelectTeam(team.teamName)}
                      />
                      
                      {isExpanded && members.length > 0 && (
                        <div className="ml-2 sm:ml-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                          {members.map(person => {
                            const personEmail = person.email ? person.email.toLowerCase() : '';
                            const personAvatar = personEmail ? avatars[personEmail] : null;
                            const personInfoflowLink = infoflowLinks[person.name];
                            const personLikes = likesData[person.name] || { total: 0, likedTodayByMe: false };
                            
                            return (
                              <PersonBubble
                                key={person.name}
                                person={person}
                                isSelected={selectedPerson === person.name}
                                onClick={() => handleSelectPerson(person.name)}
                                avatar={personAvatar}
                                infoflowLink={personInfoflowLink}
                                likesCount={personLikes.total}
                                likedTodayByMe={personLikes.likedTodayByMe}
                                onToggleLike={handleToggleLike}
                                isAdmin={isAdmin}
                              />
                            );
                          })}
                        </div>
                      )}
                      
                      {isExpanded && members.length === 0 && searchTerm && (
                        <div className="ml-2 sm:ml-12 text-center py-6 text-gray-400 text-xs bg-gray-50 rounded-lg border border-gray-100">
                          <p>该组暂无匹配的成员</p>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-12 text-gray-400 text-sm">
                  <Search size={32} className="mx-auto mb-2 text-gray-300" />
                  <p>未找到匹配的结果</p>
                </div>
              )}
            </div>
          </div>
        )}

        {(selectedPerson || selectedTeam) && (
          <>
            <div 
              className={`fixed inset-0 bg-black/20 z-40 transition-opacity duration-300 ${isClosing ? 'opacity-0' : 'opacity-100'}`}
              onClick={handleClose}
            />
            <div className={`fixed top-0 right-0 bottom-0 w-[900px] bg-white shadow-2xl z-50 flex flex-col ${isClosing ? 'animate-out slide-out-to-right duration-300' : 'animate-in slide-in-from-right duration-300'}`}>
              <div className="flex-shrink-0 bg-white border-b border-gray-200 p-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-900">详细信息</h2>
                <button
                  onClick={handleClose}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                  title="关闭"
                >
                  <X size={20} className="text-gray-500" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {selectedTeam && teams[selectedTeam] && (
                  <TeamDetail 
                    team={teams[selectedTeam]} 
                    onSelectPerson={handleSelectPerson}
                    currentMonth={currentMonth === TOTAL_VIEW ? '总计' : currentMonth}
                  />
                )}
                {selectedPerson && grouped[selectedPerson] && (
                  <PersonDetail 
                    person={grouped[selectedPerson]} 
                    onSelectPerson={handleSelectPerson}
                    onSelectTeam={handleSelectTeam}
                    currentMonth={currentMonth === TOTAL_VIEW ? '总计' : currentMonth}
                    avatar={grouped[selectedPerson].email ? avatars[grouped[selectedPerson].email.toLowerCase()] : null}
                    infoflowLink={infoflowLinks[selectedPerson]}
                    likesCount={likesData[selectedPerson]?.total || 0}
                    likedTodayByMe={likesData[selectedPerson]?.likedTodayByMe || false}
                    onToggleLike={handleToggleLike}
                    isAdmin={isAdmin}
                  />
                )}
              </div>
            </div>
          </>
        )}

        {months.length === 0 && (
          <div className="text-center py-16">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-100 mb-4">
              <Calendar size={28} className="text-gray-300" />
            </div>
            <p className="text-gray-400 text-sm mb-3">暂无月份数据</p>
            {isEdit && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setAddMonthDialogOpen(true)}>
                <Plus size={14} />
                添加第一个月份
              </Button>
            )}
          </div>
        )}

        {currentMonth && Object.keys(grouped).length === 0 && (
          <div className="text-center py-16">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-100 mb-4">
              <Search size={28} className="text-gray-300" />
            </div>
            <p className="text-gray-400 text-sm mb-1">
              {currentMonth === TOTAL_VIEW ? '总计暂无数据' : `当前月份 ${currentMonth} 暂无数据`}
            </p>
            {isEdit && currentMonth !== TOTAL_VIEW && (
              <p className="text-gray-400 text-xs">请选择月份并上传CSV文件导入</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}