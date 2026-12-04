import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { Workbook, SpreadsheetFile } = await import(pathToFileURL(require.resolve('@oai/artifact-tool')));
const reportDir = path.resolve(process.argv[2]);
const results = JSON.parse(await fs.readFile(path.join(reportDir,'results.json'),'utf8'));
const source = await fs.readFile(new URL('scenarios.txt',import.meta.url),'utf8');
const specs = source.trim().split(/\r?\n/).filter(line => !line.startsWith('#')).map(line => line.split('|'));
const wb = Workbook.create();
function table(name,title,headers,rows,widths,height) {
  const s = wb.worksheets.add(name);
  const last = String.fromCharCode(64+headers.length);
  s.getRange('A1:'+last+'1').merge();
  s.getRange('A1').values=[[title]];
  const banner=s.getRange('A1:'+last+'1');
  banner.format.fill='#153C50';
  banner.format.font.color='#FFFFFF';
  banner.format.font.bold=true;
  banner.format.font.size=14;
  banner.format.rowHeight=32;
  const header=s.getRange('A3:'+last+'3');
  header.values=[headers];
  header.format.fill='#D9ECEB';
  header.format.font.bold=true;
  header.format.rowHeight=26;
  rows.forEach((row,i)=>{
    const r=s.getRange('A'+(i+4)+':'+last+(i+4));
    r.values=[row];
    r.format.wrapText=true;
    r.format.verticalAlignment='center';
    r.format.rowHeight=height;
    if(i%2===1) r.format.fill='#F2F6F8';
  });
  widths.forEach((w,i)=>{s.getRangeByIndexes(0,i,1,1).format.columnWidth=w;});
  s.freezePanes.freezeRows(3);
  return s;
}
const overview=[
  ['Số lượt thực thi','', 'Mỗi kịch bản chạy một lần. Riêng bộ lọc Excel chạy một lần cho từng dòng dữ liệu.'],
  ['Đạt','','Mọi điều kiện kiểm tra của lượt chạy đều đạt.'],
  ['Không đạt','','Có điều kiện kiểm tra hoặc thao tác thực thi thất bại. Đọc nhật ký để phân biệt lỗi web và lỗi môi trường.'],
  ['Use case có kịch bản',specs.length,'Bảng 2.2–2.16, Chương II của Khoa Luan TT_VoPhuDien_Edit.docx.'],
  ['Phạm vi kết luận','Theo điểm kiểm tra','Nhiều use case dùng chung một lượt chạy. Mỗi ảnh ghi lại màn hình cuối của lượt đó.'],
  ['Môi trường','Web thử cục bộ','Chrome tự động và thư viện Groovy/Selenium đi cùng Katalon. OTP ở chế độ phát triển. Chưa kiểm chứng GHN, SMTP, mô hình AI ngoài hoặc giao dịch tiền thật.'],
  ['Thời gian bắt đầu',results[0]?.startedAt || '', 'Múi giờ trong nhật ký là UTC+07:00.'],
  ['Minh chứng',path.basename(reportDir),'Các đường dẫn tại trang Nhật ký tính từ thư mục chứa báo cáo. console.log lưu đầu ra của trình chạy.'],
  ['Ca bổ sung','Chưa chạy','Trang Nghiệm thu mô tả các nhánh cần kiểm tra riêng. Chỉ cập nhật kết quả sau khi có bằng chứng.']
];
const home=table('Tổng quan','NOVA PC  /  Báo cáo kiểm thử use case',['Chỉ tiêu','Giá trị','Cách đọc'],overview,[30,42,92],43);
const byId=new Map(results.map(r=>[r.id,r]));
let customer;
const customerRun=byId.get('05_Customer');
if(customerRun?.screenshot) {
  try {
    const ref=path.join(reportDir,path.dirname(customerRun.screenshot),'doi-chieu-db.json');
    customer=JSON.parse(await fs.readFile(ref,'utf8'));
  } catch(error) { if(error.code!=='ENOENT') throw error; }
}
const observed=customer?{
  '02':customer.test_email+' · xác thực trong cơ sở dữ liệu: '+(customer.verified?'có':'chưa'),
  '03':'Email đối chiếu trong luồng khách hàng: '+customer.test_email,
  '05':'Tổng tiền ghi nhận: '+Number(customer.amount_vnd).toLocaleString('vi-VN')+' đồng. ID nội bộ: '+customer.order_id,
  '06':'Trạng thái đơn trong cơ sở dữ liệu: '+customer.order_status,
  '10':'Nội dung đã lưu: '+customer.message+'. ID phiếu: '+customer.ticket_id
}:{};
const cases=specs.map(([uc,name,role,id,input,steps,expect])=>{
  const r=byId.get(id);
  const status=r?.status==='PASS'?'Đạt':r?'Cần đối chiếu':'Chưa chạy';
  return ['UC'+uc,'2.'+(Number(uc)+1),name,role,id,input,steps,expect,status,r?.status==='PASS'?(observed[uc]||'Các điểm kiểm tra ở cột điều kiện đạt đều vượt qua trong lượt '+id+'.'):r?'Lượt chạy có lỗi. Xem Nhật ký để xác định bước đã thực hiện.':'Chưa có kết quả cho lượt này.'];
});
table('Kịch bản UC','Chương II  /  Kịch bản và kết quả theo use case',['Use case','Bảng','Nghiệp vụ','Tác nhân','Lượt chạy','Điều kiện và dữ liệu','Các bước thực hiện','Điều kiện đạt','Kết quả','Thực tế'],cases,[12,10,31,21,19,39,56,52,18,38],90);
const extra=specs.map(([uc,name,role,id,input,steps,expect,label,act,goal])=>['NT'+uc,'UC'+uc,name,label,act,goal,'Chưa chạy']);
table('Nghiệm thu','Kịch bản bổ sung để nghiệm thu',['Mã ca','Use case','Nghiệp vụ','Kịch bản','Thực hiện trên dữ liệu thử','Kết quả mong đợi','Trạng thái'],extra,[12,12,30,36,62,60,19],70);
const journal=results.map(r=>[r.id,r.script,r.status,r.startedAt,r.seconds,r.browser||'',r.url||'',r.screenshot||'',r.error||'']);
table('Nhật ký','Kết quả thực thi từ results.json',['Mã lượt','Kịch bản','Kết quả','Bắt đầu','Giây','Chrome','URL cuối','Ảnh minh chứng','Lỗi ghi nhận'],journal,[19,23,15,39,14,23,58,43,65],46);
const inputs=results.filter(r=>r.script==='09_ExcelCatalog').map(r=>[r.id,'UC04',r.variables.category,Number(r.variables.maxPrice),r.variables.expected==='EMPTY'?'Hiện trạng thái trống và không có giá sản phẩm.':'Có sản phẩm. Mọi giá hiển thị đều trong mức tối đa.',r.status]);
if(inputs.length) table('Bộ lọc Excel','Các dòng dữ liệu thực tế đã chạy',['Mã lượt','Use case','Danh mục','Giá tối đa (đồng)','Điều kiện đạt','Kết quả'],inputs,[18,14,24,26,68,17],43);
for (const [i,formula] of [
  [4,"=COUNTA('Nhật ký'!A4:A"+(results.length+3)+")"],
  [5,"=COUNTIF('Nhật ký'!C4:C"+(results.length+3)+",\"PASS\")"],
  [6,"=COUNTIF('Nhật ký'!C4:C"+(results.length+3)+",\"FAIL\")"]
]) home.getRange('B'+i).formulas=[[formula]];
const output=path.join(reportDir,'Bao-cao-kiem-thu-NOVA-PC.xlsx');
await (await SpreadsheetFile.exportXlsx(wb)).save(output);
console.log(output);
