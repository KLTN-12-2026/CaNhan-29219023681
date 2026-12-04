import nova.Session
import java.net.URLEncoder

def limit = new BigDecimal(maxPrice.toString()).longValueExact()
def state = expected.toString().trim()
assert limit > 0 && state in ['HAS_RESULTS','EMPTY'] : "Dữ liệu Excel không hợp lệ ở dòng " + caseId
Session.test('Excel-' + caseId.toString().replaceAll(/[^a-zA-Z0-9_-]/, '_')) { p ->
    def slug = URLEncoder.encode(category.toString().trim(), 'UTF-8').replace('+','%20')
    p.go('/category/' + slug + '?maxPrice=' + limit)
    p.text('h1',category.toString().trim())
    if (state == 'EMPTY') {
        p.text('.p5-empty-state','Không tìm thấy sản phẩm phù hợp')
        assert p.all('.p1-price-now').isEmpty()
    } else {
        p.el('.p1-price-now')
        def prices = p.all('.p1-price-now').collect { it.text.replaceAll(/[^0-9]/,'').toLong() }
        assert prices && prices.every { it <= limit } : "Giá vượt giới hạn ở dòng " + caseId
    }
}
