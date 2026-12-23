-- صفحة التبرع العامة: الآيات بلا تكرار لكل طالب كما في التقارير (uniqueVerses في index.html)،
-- و«بانتظار المراجعة» لا تُعدّ حلقة (بلا محفّظ ولا تسجيل منذ إنشائها)، وطلابها يبقون في عدد الطلاب.
-- تغيير نص دالة واحدة فقط، والصلاحيات كما هي. التراجع: أعد تطبيق 2026-12-23-public-stats-no-demo.sql
create or replace function public.public_stats__acct_base()
returns json
language sql stable security definer set search_path to 'public'
as $function$
  with demo as (
    select unnest(array[
      'e2c869f5-03c7-402a-bb7f-eee32817086d',
      'd9693b59-7aaf-4a21-a77e-64c409260c5e'
    ]::uuid[]) as id
  ), q(n, name, v) as (
    values
      (1,'الفاتحة',7),(2,'البقرة',286),(3,'آل عمران',200),(4,'النساء',176),(5,'المائدة',120),(6,'الأنعام',165),
      (7,'الأعراف',206),(8,'الأنفال',75),(9,'التوبة',129),(10,'يونس',109),(11,'هود',123),(12,'يوسف',111),
      (13,'الرعد',43),(14,'إبراهيم',52),(15,'الحجر',99),(16,'النحل',128),(17,'الإسراء',111),(18,'الكهف',110),
      (19,'مريم',98),(20,'طه',135),(21,'الأنبياء',112),(22,'الحج',78),(23,'المؤمنون',118),(24,'النور',64),
      (25,'الفرقان',77),(26,'الشعراء',227),(27,'النمل',93),(28,'القصص',88),(29,'العنكبوت',69),(30,'الروم',60),
      (31,'لقمان',34),(32,'السجدة',30),(33,'الأحزاب',73),(34,'سبأ',54),(35,'فاطر',45),(36,'يس',83),
      (37,'الصافات',182),(38,'ص',88),(39,'الزمر',75),(40,'غافر',85),(41,'فصلت',54),(42,'الشورى',53),
      (43,'الزخرف',89),(44,'الدخان',59),(45,'الجاثية',37),(46,'الأحقاف',35),(47,'محمد',38),(48,'الفتح',29),
      (49,'الحجرات',18),(50,'ق',45),(51,'الذاريات',60),(52,'الطور',49),(53,'النجم',62),(54,'القمر',55),
      (55,'الرحمن',78),(56,'الواقعة',96),(57,'الحديد',29),(58,'المجادلة',22),(59,'الحشر',24),(60,'الممتحنة',13),
      (61,'الصف',14),(62,'الجمعة',11),(63,'المنافقون',11),(64,'التغابن',18),(65,'الطلاق',12),(66,'التحريم',12),
      (67,'الملك',30),(68,'القلم',52),(69,'الحاقة',52),(70,'المعارج',44),(71,'نوح',28),(72,'الجن',28),
      (73,'المزمل',20),(74,'المدثر',56),(75,'القيامة',40),(76,'الإنسان',31),(77,'المرسلات',50),(78,'النبأ',40),
      (79,'النازعات',46),(80,'عبس',42),(81,'التكوير',29),(82,'الانفطار',19),(83,'المطففين',36),(84,'الانشقاق',25),
      (85,'البروج',22),(86,'الطارق',17),(87,'الأعلى',19),(88,'الغاشية',26),(89,'الفجر',30),(90,'البلد',20),
      (91,'الشمس',15),(92,'الليل',21),(93,'الضحى',11),(94,'الشرح',8),(95,'التين',8),(96,'العلق',19),
      (97,'القدر',5),(98,'البينة',8),(99,'الزلزلة',8),(100,'العاديات',11),(101,'القارعة',11),(102,'التكاثر',8),
      (103,'العصر',3),(104,'الهمزة',9),(105,'الفيل',5),(106,'قريش',4),(107,'الماعون',7),(108,'الكوثر',3),
      (109,'الكافرون',6),(110,'النصر',3),(111,'المسد',5),(112,'الإخلاص',4),(113,'الفلق',5),(114,'الناس',6)
  ), recs as (
    select m.id, m.student_id, a.n as an, b.n as bn, m.ayah_from as af, m.ayah_to as at, coalesce(m.verses_count, 0) as vc
    from memorization_log m
    left join q a on a.name = m.surah_from
    left join q b on b.name = m.surah_to
    where m.date >= date_trunc('month', current_date)::date
      and not exists (select 1 from students s where s.id = m.student_id and s.circle_id in (select id from demo))
  ), segs as (
    -- مقاطع السجل سورةً سورة، في الاتجاهين
    select r.id, r.student_id, q.n,
      case when q.n = r.an then r.af else 1 end as x,
      case when q.n = r.bn then r.at else q.v end as y
    from recs r join q on q.n between least(r.an, r.bn) and greatest(r.an, r.bn)
    where r.an is not null and r.bn is not null and r.af > 0 and r.at > 0 and (r.an <> r.bn or r.at >= r.af)
  ), sized as (
    -- سجل فوق 600 آية خطأ إدخال في الغالب، فلا يدخل المجموع
    select r.id, r.vc, l.c is not null as has_range
    from recs r left join (select id, sum(y - x + 1) as c from segs group by id) l on l.id = r.id
    where coalesce(nullif(l.c, 0), r.vc) <= 600
  )
  select json_build_object(
    'circles_count', (select count(*) from circles c
      where c.id not in (select id from demo) and c.id <> '949d86ce-a65e-4e20-94be-a93491813102'),
    'students_count', (select count(*) from students s where s.circle_id is null or s.circle_id not in (select id from demo)),
    'total_verses_memorized',
      (select count(*) from (
        select distinct g.student_id, g.n, k from segs g join sized z on z.id = g.id
        cross join lateral generate_series(g.x, g.y) k) d)
      + (select coalesce(sum(vc), 0) from sized where not has_range)
  );
$function$;
