BEGIN;

ALTER TABLE "Product" ALTER COLUMN "unitOfMeasure" SET DEFAULT 'cái';

UPDATE "Organization" AS target SET "name" = translated.vi
FROM (VALUES
  ('Default Cafe', 'Quán cà phê mẫu')
) AS translated(en, vi)
WHERE target."id" = '00000000-0000-0000-0000-000000000000'
  AND target."name" = translated.en;

UPDATE "User" AS target SET "name" = translated.vi
FROM (VALUES
  ('Admin User', 'Quản trị viên')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."name" = translated.en AND target.email = 'admin@cafe.com';

UPDATE "Product" AS target SET "name" = translated.vi
FROM (VALUES
  ('Masala Chai', 'Trà sữa Masala'),
  ('Green Tea', 'Trà xanh'),
  ('Hot Chocolate', 'Sô cô la nóng'),
  ('Flat White', 'Cà phê Flat White'),
  ('Cold Coffee', 'Cà phê sữa lạnh'),
  ('Iced Americano', 'Americano đá'),
  ('Cold Brew', 'Cà phê ủ lạnh'),
  ('Mango Lassi', 'Lassi xoài'),
  ('Lemon Soda', 'Soda chanh'),
  ('Virgin Mojito', 'Mojito không cồn'),
  ('Iced Tea', 'Trà đá'),
  ('Sparkling Water', 'Nước khoáng có ga'),
  ('Oreo Shake', 'Sữa lắc Oreo'),
  ('Strawberry Shake', 'Sữa lắc dâu'),
  ('Veg Sandwich', 'Sandwich rau củ'),
  ('Cheese Toast', 'Bánh mì nướng phô mai'),
  ('Nachos', 'Bánh ngô nachos'),
  ('French Fries', 'Khoai tây chiên'),
  ('Onion Rings', 'Hành tây chiên vòng'),
  ('Paneer Pasta', 'Mì Ý phô mai paneer'),
  ('Club Sandwich', 'Sandwich nhiều tầng'),
  ('Grilled Chicken', 'Gà nướng'),
  ('Veg Platter', 'Rau củ thập cẩm'),
  ('Fish & Chips', 'Cá và khoai tây chiên'),
  ('Chocolate Cake', 'Bánh sô cô la'),
  ('Gulab Jamun', 'Bánh sữa Gulab Jamun'),
  ('Brownie', 'Bánh brownie'),
  ('Cheesecake', 'Bánh phô mai'),
  ('Orange Juice', 'Nước ép cam'),
  ('Watermelon Juice', 'Nước ép dưa hấu'),
  ('Pineapple Juice', 'Nước ép dứa'),
  ('Mixed Fruit Juice', 'Nước ép trái cây hỗn hợp'),
  ('Sugarcane Juice', 'Nước mía'),
  ('Chocolate Shake', 'Sữa lắc sô cô la'),
  ('Vanilla Shake', 'Sữa lắc vani'),
  ('Mango Shake', 'Sữa lắc xoài'),
  ('Banana Shake', 'Sữa lắc chuối'),
  ('Butterscotch Shake', 'Sữa lắc caramel bơ'),
  ('Caesar Salad', 'Salad Caesar'),
  ('Greek Salad', 'Salad Hy Lạp'),
  ('Garden Salad', 'Salad rau vườn'),
  ('Pasta Salad', 'Salad mì Ý'),
  ('Fruit Salad', 'Salad trái cây'),
  ('Tomato Soup', 'Súp cà chua'),
  ('Mushroom Soup', 'Súp nấm'),
  ('Sweet Corn Soup', 'Súp ngô ngọt'),
  ('Hot & Sour Soup', 'Súp chua cay'),
  ('Veg Clear Soup', 'Súp rau củ thanh'),
  ('Paneer Tikka', 'Phô mai paneer nướng'),
  ('Veg Spring Rolls', 'Chả giò rau củ'),
  ('Chicken Wings', 'Cánh gà'),
  ('Stuffed Mushrooms', 'Nấm nhồi'),
  ('Bruschetta', 'Bánh mì nướng bruschetta'),
  ('Veg Burger', 'Burger rau củ'),
  ('Cheese Burger', 'Burger phô mai'),
  ('Chicken Burger', 'Burger gà'),
  ('Double Patty Burger', 'Burger hai lớp nhân'),
  ('Mushroom Burger', 'Burger nấm'),
  ('Margherita Pizza', 'Pizza Margherita'),
  ('Veg Supreme Pizza', 'Pizza rau củ đặc biệt'),
  ('Pepperoni Pizza', 'Pizza xúc xích pepperoni'),
  ('BBQ Chicken Pizza', 'Pizza gà nướng BBQ'),
  ('Farmhouse Pizza', 'Pizza kiểu đồng quê'),
  ('Penne Arrabbiata', 'Mì ống sốt cà chua cay'),
  ('Spaghetti Aglio', 'Mì Ý xào tỏi'),
  ('Mac & Cheese', 'Nui phô mai'),
  ('Pesto Pasta', 'Mì Ý sốt pesto'),
  ('Veg Biryani', 'Cơm biryani rau củ'),
  ('Chicken Biryani', 'Cơm biryani gà'),
  ('Fried Rice', 'Cơm chiên'),
  ('Thai Basil Bowl', 'Cơm húng quế Thái'),
  ('Quinoa Bowl', 'Tô hạt diêm mạch'),
  ('Paneer Wrap', 'Bánh cuộn phô mai paneer'),
  ('Chicken Wrap', 'Bánh cuộn gà'),
  ('Veg Frankie', 'Bánh cuộn rau củ kiểu Ấn'),
  ('Cheese Wrap', 'Bánh cuộn phô mai'),
  ('Falafel Wrap', 'Bánh cuộn chả đậu gà'),
  ('Croissant', 'Bánh sừng bò'),
  ('Blueberry Muffin', 'Bánh muffin việt quất'),
  ('Cinnamon Roll', 'Bánh cuộn quế'),
  ('Banana Bread', 'Bánh mì chuối'),
  ('Sourdough Toast', 'Bánh mì men tự nhiên nướng'),
  ('Vanilla Ice Cream', 'Kem vani'),
  ('Chocolate Ice Cream', 'Kem sô cô la'),
  ('Strawberry Ice Cream', 'Kem dâu'),
  ('Protein Smoothie', 'Sinh tố giàu đạm'),
  ('Detox Green Juice', 'Nước ép rau xanh'),
  ('Turmeric Latte', 'Latte nghệ'),
  ('Chef Special', 'Món đặc biệt của đầu bếp'),
  ('Weekend Brunch Box', 'Suất ăn sáng muộn cuối tuần'),
  ('Combo Meal A', 'Suất ăn A'),
  ('Combo Meal B', 'Suất ăn B'),
  ('Mocha', 'Cà phê mocha'),
  ('Hazelnut Latte', 'Latte hạt phỉ'),
  ('Vanilla Latte', 'Latte vani'),
  ('Chai Latte', 'Latte trà gia vị'),
  ('Matcha Latte', 'Latte matcha'),
  ('Turmeric Cappuccino', 'Cappuccino nghệ'),
  ('Cardamom Coffee', 'Cà phê bạch đậu khấu'),
  ('Café Doppio', 'Espresso đôi'),
  ('Iced Matcha', 'Matcha đá'),
  ('Iced Caramel Latte', 'Latte caramel đá'),
  ('Blue Lagoon', 'Soda Blue Lagoon'),
  ('Rose Lemonade', 'Nước chanh hoa hồng'),
  ('Cucumber Cooler', 'Nước dưa leo mát lạnh'),
  ('Tamarind Soda', 'Soda me'),
  ('Watermelon Lemonade', 'Nước chanh dưa hấu'),
  ('Peri Peri Fries', 'Khoai chiên vị peri peri'),
  ('Loaded Nachos', 'Nachos thập cẩm'),
  ('Mozzarella Sticks', 'Phô mai que mozzarella'),
  ('Garlic Bread', 'Bánh mì bơ tỏi'),
  ('Pita with Hummus', 'Bánh pita ăn kèm sốt đậu gà'),
  ('Cheese Fries', 'Khoai chiên phô mai'),
  ('Crispy Corn', 'Ngô chiên giòn'),
  ('Butter Chicken', 'Gà sốt bơ'),
  ('Dal Makhani', 'Đậu hầm bơ kiểu Ấn'),
  ('Kadai Paneer', 'Phô mai paneer xào gia vị'),
  ('Pav Bhaji', 'Bánh mì ăn kèm cà ri rau củ'),
  ('Chole Bhature', 'Cà ri đậu gà kèm bánh chiên'),
  ('Masala Dosa', 'Bánh dosa nhân khoai tây'),
  ('Veg Noodles', 'Mì xào rau củ'),
  ('Egg Fried Rice', 'Cơm chiên trứng'),
  ('Kulfi', 'Kem kulfi'),
  ('Rasmalai', 'Bánh sữa rasmalai'),
  ('Kheer', 'Chè gạo sữa kheer'),
  ('Chocolate Mousse', 'Mousse sô cô la'),
  ('Panna Cotta', 'Panna cotta'),
  ('Waffle', 'Bánh quế'),
  ('Crème Brûlée', 'Kem trứng nướng'),
  ('Pomegranate Juice', 'Nước ép lựu'),
  ('Beetroot Juice', 'Nước ép củ dền'),
  ('Carrot Ginger Juice', 'Nước ép cà rốt gừng'),
  ('Kiwi Juice', 'Nước ép kiwi'),
  ('Guava Juice', 'Nước ép ổi'),
  ('Coconut Water', 'Nước dừa'),
  ('Kitkat Shake', 'Sữa lắc KitKat'),
  ('Caramel Shake', 'Sữa lắc caramel'),
  ('Peanut Butter Shake', 'Sữa lắc bơ đậu phộng'),
  ('Rose Shake', 'Sữa lắc hoa hồng'),
  ('Saffron Shake', 'Sữa lắc nghệ tây'),
  ('Quinoa Salad', 'Salad diêm mạch'),
  ('Avocado Salad', 'Salad bơ'),
  ('Chickpea Salad', 'Salad đậu gà'),
  ('Watermelon Feta Salad', 'Salad dưa hấu phô mai feta'),
  ('Roasted Veggie Salad', 'Salad rau củ nướng'),
  ('Lentil Soup', 'Súp đậu lăng'),
  ('Pumpkin Soup', 'Súp bí đỏ'),
  ('Broccoli Soup', 'Súp bông cải xanh'),
  ('Minestrone Soup', 'Súp rau củ kiểu Ý'),
  ('Manchow Soup', 'Súp Manchow'),
  ('Chilli Paneer', 'Phô mai paneer xào ớt'),
  ('Hara Bhara Kebab', 'Chả rau củ kiểu Ấn'),
  ('Tandoori Mushroom', 'Nấm nướng tandoori'),
  ('Crispy Calamari', 'Mực chiên giòn'),
  ('Dhokla', 'Bánh hấp dhokla'),
  ('Dahi Puri', 'Bánh puri sữa chua'),
  ('BBQ Veggie Burger', 'Burger rau củ nướng BBQ'),
  ('Spicy Jalapeño Burger', 'Burger ớt jalapeño cay'),
  ('Smash Burger', 'Burger thịt ép chảo'),
  ('Teriyaki Burger', 'Burger sốt teriyaki'),
  ('Breakfast Burger', 'Burger ăn sáng'),
  ('Pesto Veggie Pizza', 'Pizza rau củ sốt pesto'),
  ('Four Cheese Pizza', 'Pizza bốn loại phô mai'),
  ('Mushroom & Olive Pizza', 'Pizza nấm và ô liu'),
  ('Paneer Tikka Pizza', 'Pizza phô mai paneer nướng'),
  ('Neapolitan Pizza', 'Pizza kiểu Napoli'),
  ('Cacio e Pepe', 'Mì Ý phô mai và tiêu'),
  ('Creamy Mushroom Pasta', 'Mì Ý sốt kem nấm'),
  ('Tomato Basil Pasta', 'Mì Ý sốt cà chua húng quế'),
  ('Spinach Ricotta Pasta', 'Mì Ý cải bó xôi và phô mai ricotta'),
  ('Pasta Primavera', 'Mì Ý rau củ mùa xuân'),
  ('Mushroom Biryani', 'Cơm biryani nấm'),
  ('Schezwan Fried Rice', 'Cơm chiên Tứ Xuyên'),
  ('Poke Bowl', 'Cơm trộn poke'),
  ('Korean Rice Bowl', 'Cơm trộn Hàn Quốc'),
  ('Coconut Rice', 'Cơm dừa'),
  ('Egg Roll', 'Bánh cuộn trứng'),
  ('Shawarma Wrap', 'Bánh cuộn thịt shawarma'),
  ('Mexican Burrito', 'Bánh burrito Mexico'),
  ('Grilled Veggie Wrap', 'Bánh cuộn rau củ nướng'),
  ('Hummus Wrap', 'Bánh cuộn sốt đậu gà'),
  ('Chocolate Muffin', 'Bánh muffin sô cô la'),
  ('Almond Croissant', 'Bánh sừng bò hạnh nhân'),
  ('Carrot Cake', 'Bánh cà rốt'),
  ('Lemon Tart', 'Bánh tart chanh'),
  ('Focaccia Bread', 'Bánh mì focaccia'),
  ('Pistachio Ice Cream', 'Kem hạt dẻ cười'),
  ('Butterscotch Ice Cream', 'Kem caramel bơ'),
  ('Mango Sorbet', 'Kem sorbet xoài'),
  ('Cookies & Cream', 'Kem bánh quy'),
  ('Ice Cream Sundae', 'Kem ly trái cây'),
  ('Acai Smoothie Bowl', 'Tô sinh tố acai'),
  ('Wheatgrass Shot', 'Nước ép cỏ lúa mì'),
  ('Aloe Vera Drink', 'Nước nha đam'),
  ('Kombucha', 'Trà kombucha'),
  ('Chia Lemonade', 'Nước chanh hạt chia'),
  ('Ginger Lemon Tea', 'Trà chanh gừng'),
  ('Hibiscus Iced Tea', 'Trà atisô đỏ đá'),
  ('Mint Lemonade', 'Nước chanh bạc hà'),
  ('Jaljeera', 'Nước gia vị jaljeera'),
  ('Buttermilk', 'Sữa lên men'),
  ('Combo Meal C', 'Suất ăn C'),
  ('Family Feast Box', 'Hộp món ngon gia đình'),
  ('Date Night For Two', 'Suất ăn cho hai người'),
  ('Kids Meal', 'Suất ăn trẻ em')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."name" = translated.en;

UPDATE "Product" AS target SET "description" = translated.vi
FROM (VALUES
  ('Rich, concentrated shot of pure espresso coffee.', 'Cà phê espresso nguyên chất, đậm vị.'),
  ('Double shot of espresso topped with a smooth layer of warm, foamy milk.', 'Espresso đôi phủ sữa nóng và bọt sữa mịn.'),
  ('Traditional Indian tea brewed with fragrant spices and fresh milk.', 'Trà sữa Ấn Độ nấu với gia vị thơm.'),
  ('Chilled blended coffee served creamy and topped with chocolate syrup.', 'Cà phê xay lạnh béo mịn, phủ siro sô cô la.'),
  ('Sweet, refreshing yogurt shake blended with fresh mango pulp.', 'Sữa chua xay với xoài chín tươi.'),
  ('Espresso shots poured over ice and cold water for a crisp start.', 'Espresso pha cùng nước lạnh và đá.'),
  ('Fresh toasted bread packed with sliced vegetables and mint chutney.', 'Bánh mì nướng kẹp rau củ và sốt bạc hà.'),
  ('Crispy toasted bread loaded with melted cheddar cheese and herbs.', 'Bánh mì nướng giòn phủ phô mai cheddar tan chảy và rau thơm.'),
  ('Italian penne pasta tossed in a creamy spiced tomato sauce with paneer cubes.', 'Mì penne sốt cà chua kem gia vị, ăn kèm phô mai paneer.'),
  ('Double-decker sandwich with layered vegetables, cheese, and house spread.', 'Sandwich nhiều tầng kẹp rau củ, phô mai và sốt của quán.'),
  ('Decadent, moist slice of double chocolate cake.', 'Bánh sô cô la mềm ẩm, đậm vị.'),
  ('Warm, soft milk-solid dumplings soaked in cardamom syrup.', 'Bánh sữa mềm dùng ấm, ngâm siro bạch đậu khấu.')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."description" = translated.en;

UPDATE "Product" AS target SET "unitOfMeasure" = translated.vi
FROM (VALUES
  ('cup', 'tách'),
  ('glass', 'ly'),
  ('piece', 'cái'),
  ('plate', 'đĩa'),
  ('slice', 'lát'),
  ('bottle', 'chai'),
  ('bowl', 'tô'),
  ('scoop', 'viên'),
  ('set', 'phần'),
  ('shot', 'suất nhỏ')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."unitOfMeasure" = translated.en;

UPDATE "ProductCategory" AS target SET "name" = translated.vi
FROM (VALUES
  ('Hot Drinks', 'Đồ uống nóng'),
  ('Cold Drinks', 'Đồ uống lạnh'),
  ('Snacks', 'Món ăn nhẹ'),
  ('Mains', 'Món chính'),
  ('Desserts', 'Tráng miệng'),
  ('Juices', 'Nước ép'),
  ('Milkshakes', 'Sữa lắc'),
  ('Salads', 'Salad'),
  ('Soups', 'Súp'),
  ('Starters', 'Khai vị'),
  ('Burgers', 'Burger'),
  ('Pasta', 'Mì Ý'),
  ('Rice Bowls', 'Cơm tô'),
  ('Wraps & Rolls', 'Bánh cuộn'),
  ('Beverages', 'Đồ uống'),
  ('Bakery', 'Bánh nướng'),
  ('Ice Cream', 'Kem'),
  ('Health Drinks', 'Đồ uống dinh dưỡng'),
  ('Specials', 'Món đặc biệt')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."name" = translated.en AND NOT EXISTS (SELECT 1 FROM "ProductCategory" other WHERE other."organizationId" = target."organizationId" AND other.name = translated.vi);

UPDATE "Floor" AS target SET "name" = translated.vi
FROM (VALUES
  ('Ground Floor', 'Tầng trệt'),
  ('Rooftop', 'Sân thượng'),
  ('First Floor', 'Tầng một')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."name" = translated.en;

UPDATE "Promotion" AS target SET "name" = translated.vi
FROM (VALUES
  ('Happy Hour Deal', 'Ưu đãi giờ vàng'),
  ('Lunch Special', 'Ưu đãi bữa trưa'),
  ('Weekend Bonanza', 'Ưu đãi cuối tuần')
) AS translated(en, vi)
WHERE target."organizationId" = '00000000-0000-0000-0000-000000000000'
  AND target."name" = translated.en;

COMMIT;
