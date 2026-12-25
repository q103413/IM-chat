INSERT INTO people(handle,name,avatar,demo) VALUES
('yuchuan','江屿川',0,true), ('xiaoyu','林小雨',1,true), ('yihang','陈一航',2,true),
('nan','南知夏',3,true), ('alex','周远',4,true), ('momo','许沫',5,true),
('kai','阿凯',6,true), ('qing','苏晴',7,true), ('mikan','橘子',8,true);
INSERT INTO rooms (title,kind,pair,owner,icon,notice) VALUES
('周末出逃计划','group',null,2,'camp','周六早上 8:30 地铁 2 号线 A 口集合。记得带上外套、防晒和水，山里早晚温差大。'),
('','direct','1:2',1,'',''),
('灵感设计局','group',null,1,'design','每周三下午分享近期的设计灵感。'),
('','direct','1:3',1,'',''),
('咖啡研究所','group',null,4,'coffee','分享好喝的咖啡和新发现的小店。'),
('','direct','1:4',1,'',''),
('','direct','1:5',1,'',''),
('光影俱乐部','group',null,5,'photo','欢迎大家分享自己的作品。'),
('','direct','1:9',1,'',''),
('','direct','1:8',1,'','');
INSERT INTO members(room,uid)
SELECT r,unnest(a) FROM (VALUES
(1,ARRAY[1,2,3,4,5,6]),(2,ARRAY[1,2]),(3,ARRAY[1,3,4,6,7,8]),(4,ARRAY[1,3]),
(5,ARRAY[1,4,6,7,8,9]),(6,ARRAY[1,4]),(7,ARRAY[1,5]),(8,ARRAY[1,2,3,5,7]),(9,ARRAY[1,9]),(10,ARRAY[1,8])) s(r,a);
INSERT INTO messages(room,sender,body,kind,client,at)
SELECT room,sender,body,kind,'seed-'||i,now()-minutes*interval '1 minute' FROM (VALUES
(1,10,8,'下周见～','text',1950),
(2,9,9,'猫粮收到了，谢谢！🐾','text',1520),
(3,8,7,'下次一起去拍日落吧','text',1200),
(4,7,5,'好的，到时候联系','text',980),
(5,6,4,'哈哈哈，这个好可爱！','text',140),
(6,5,7,'分享一家新开的手冲店 ☕','text',89),
(7,4,1,'片子修好记得发我一份','text',69),
(8,4,3,'没问题，交给我吧','text',62),
(9,3,6,'大家看看这版配色如何？','text',46),
(10,2,2,'对了，明天有空吗？','text',34),
(11,2,2,'晚上一起去吃火锅吧 🍲','text',25),
(12,1,3,'我刚把周末要带的东西整理了一下','text',17),
(13,1,3,'露营装备清单.txt','file',16),
(14,1,2,'找到一个超美的露营地，大家看看这里怎么样？🏕️','text',12),
(15,1,2,'湖畔营地.webp','image',12),
(16,1,1,'哇，这也太美了！就去这里吧 😍','text',9),
(17,1,3,'我带帐篷和天幕，还缺什么？','text',6),
(18,1,4,'那我来准备零食和饮料！🙋🏻‍♀️','text',3),
(19,1,1,'好呀，周六早上 8:30 集合，大家别迟到啦～','text',1)
) s(i,room,sender,body,kind,minutes) ORDER BY i;
UPDATE messages SET bytes=length(convert_to('露营清单：帐篷、天幕、地垫、折叠椅、睡袋、头灯、充电宝、防晒、饮用水、零食、垃圾袋。','UTF8')),mime='text/plain' WHERE id=13;
INSERT INTO blobs VALUES (13,convert_to('露营清单：帐篷、天幕、地垫、折叠椅、睡袋、头灯、充电宝、防晒、饮用水、零食、垃圾袋。','UTF8'));
UPDATE members SET seen=(SELECT max(id) FROM messages WHERE room=members.room), pinned=room=1, muted=room=5;
UPDATE members SET seen=0 WHERE uid=1 AND room IN (2,3,6);
INSERT INTO reactions VALUES(1,15,'❤️'),(4,15,'❤️'),(6,15,'❤️');
INSERT INTO stars VALUES(1,15),(1,13);
